import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { PostTransferHandler } from '@/modules/ledger/application/commands/post-transfer';
import { ENTRY_POSTED } from '@/modules/ledger/application/events';
import { AccountType } from '@/modules/ledger/domain/entities/account';
import type { EventPublisher } from '@/modules/ledger/domain/ports/event-publisher';
import type { OutboxEvent } from '@/modules/ledger/domain/ports/outbox.repository';
import { OutboxWorker } from '@/modules/ledger/infrastructure/outbox/outbox.worker';
import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { SystemClock } from '@/shared/kernel/ports/clock';
import { UuidGenerator } from '@/shared/kernel/ports/id-generator';

import {
  countRows,
  createTestDataSource,
  truncateAll,
} from '../helpers/database';
import { USD, account, seedAccounts } from '../helpers/fixtures';

const SETTLEMENT = 'system:settlement:USD';
const CUSTOMER = 'customer:sergio:USD';

class RecordingPublisher implements EventPublisher {
  readonly published: OutboxEvent[] = [];
  failuresLeft = 0;

  publish(event: OutboxEvent): Promise<void> {
    if (this.failuresLeft > 0) {
      this.failuresLeft -= 1;
      return Promise.reject(new Error('broker unavailable'));
    }
    this.published.push(event);
    return Promise.resolve();
  }
}

describe('Transactional outbox', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let transfer: PostTransferHandler;
  let publisher: RecordingPublisher;

  beforeAll(async () => {
    dataSource = await createTestDataSource({ maxConnections: 10 });
    unitOfWork = new PostgresUnitOfWork(dataSource);
    transfer = new PostTransferHandler(
      unitOfWork,
      new SystemClock(),
      new UuidGenerator(),
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);
    publisher = new RecordingPublisher();

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        account(SETTLEMENT, USD, AccountType.ASSET, true),
        account(CUSTOMER, USD, AccountType.LIABILITY, false),
      ]),
    );
  });

  const fund = (key: string) =>
    transfer.execute({
      idempotencyKey: key,
      actorId: 'test',
      fromAccountId: SETTLEMENT,
      toAccountId: CUSTOMER,
      amount: { amount: '25.00', currency: 'USD' },
    });

  it('writes the event in the same transaction as the entry', async () => {
    await fund('outbox-1');

    expect(await countRows(dataSource, 'journal_entries')).toBe(1);
    expect(await countRows(dataSource, 'outbox_events')).toBe(1);
  });

  it('leaves no event behind when the transaction rolls back', async () => {
    // No dual write: if the entry did not happen, nobody is told it did.
    await expect(
      transfer.execute({
        idempotencyKey: 'outbox-fails',
        actorId: 'test',
        fromAccountId: CUSTOMER,
        toAccountId: SETTLEMENT,
        amount: { amount: '999.00', currency: 'USD' },
      }),
    ).rejects.toThrow();

    expect(await countRows(dataSource, 'outbox_events')).toBe(0);
  });

  it('publishes pending events and marks them delivered', async () => {
    await fund('outbox-2');

    const worker = new OutboxWorker(dataSource, publisher);
    const result = await worker.drainOnce();

    expect(result.published).toBe(1);
    expect(publisher.published[0].type).toBe(ENTRY_POSTED);

    const rows: { status: string }[] = await dataSource.query(
      `SELECT status FROM outbox_events`,
    );
    expect(rows[0].status).toBe('PUBLISHED');
  });

  it('does not publish the same event twice', async () => {
    await fund('outbox-3');

    const worker = new OutboxWorker(dataSource, publisher);
    await worker.drainOnce();
    const second = await worker.drainOnce();

    expect(second.published).toBe(0);
    expect(publisher.published).toHaveLength(1);
  });

  it('backs off a failed delivery instead of dropping it', async () => {
    await fund('outbox-4');
    publisher.failuresLeft = 1;

    const worker = new OutboxWorker(dataSource, publisher, {
      baseBackoffSeconds: 0,
    });

    const first = await worker.drainOnce();
    expect(first.retried).toBe(1);

    const rows: { status: string; attempts: number; last_error: string }[] =
      await dataSource.query(
        `SELECT status, attempts, last_error FROM outbox_events`,
      );
    expect(rows[0]).toMatchObject({ status: 'PENDING', attempts: 1 });
    expect(rows[0].last_error).toContain('broker unavailable');

    const second = await worker.drainOnce();
    expect(second.published).toBe(1);
  });

  it('parks an event nobody can deliver, and says so where an operator will see it', async () => {
    // The worker logs at error level when it gives up. Silenced and asserted
    // rather than left to print: a red block in a passing run teaches the
    // reader to ignore red blocks.
    const logged: unknown[][] = [];
    const spy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation((...args: unknown[]) => {
        logged.push(args);
      });

    try {
      await fund('outbox-5');
      publisher.failuresLeft = 10;

      const worker = new OutboxWorker(dataSource, publisher, {
        maxAttempts: 3,
        baseBackoffSeconds: 0,
      });

      await worker.drainOnce();
      await worker.drainOnce();
      const third = await worker.drainOnce();

      expect(third.parked).toBe(1);

      const rows: { id: string; status: string; attempts: number }[] =
        await dataSource.query(
          `SELECT id, status, attempts FROM outbox_events`,
        );
      // Parked, not deleted: an undeliverable event is something to look at.
      expect(rows[0]).toMatchObject({ status: 'PARKED', attempts: 3 });

      // Giving up silently would be the actual bug. The event id and the cause
      // both have to reach the log, or nobody finds out.
      const record = JSON.stringify(logged);
      expect(record).toContain(rows[0].id);
      expect(record).toContain('broker unavailable');
    } finally {
      spy.mockRestore();
    }
  });
});
