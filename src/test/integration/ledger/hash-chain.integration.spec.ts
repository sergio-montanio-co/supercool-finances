import { DataSource } from 'typeorm';

import { PostTransferHandler } from '@/modules/ledger/application/commands/post-transfer';
import { AccountType } from '@/modules/ledger/domain/entities/account';
import { GENESIS_HASH } from '@/modules/ledger/domain/services/hash-chain';
import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { SystemClock } from '@/shared/kernel/ports/clock';
import { UuidGenerator } from '@/shared/kernel/ports/id-generator';

import { createTestDataSource, truncateAll } from '../helpers/database';
import { USD, account, seedAccounts } from '../helpers/fixtures';

const SETTLEMENT = 'system:settlement:USD';
const CUSTOMER = 'customer:sergio:USD';

describe('Tamper-evident hash chain', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let transfer: PostTransferHandler;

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
    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        account(SETTLEMENT, USD, AccountType.ASSET, true),
        account(CUSTOMER, USD, AccountType.LIABILITY, false),
      ]),
    );
  });

  const post = (key: string, amount: string) =>
    transfer.execute({
      idempotencyKey: key,
      actorId: 'test',
      fromAccountId: SETTLEMENT,
      toAccountId: CUSTOMER,
      amount: { amount, currency: 'USD' },
    });

  const verify = () =>
    unitOfWork.withTransaction((context) => context.journal.verifyHashChain());

  // The append-only triggers are the first line. Disabling them is what an
  // attacker with database access would do, and is exactly the case the chain
  // exists for.
  const tamper = async (sql: string, params: unknown[]) => {
    await dataSource.query('ALTER TABLE journal_entries DISABLE TRIGGER journal_entries_append_only');
    await dataSource.query('ALTER TABLE postings DISABLE TRIGGER postings_append_only');
    try {
      await dataSource.query(sql, params);
    } finally {
      await dataSource.query('ALTER TABLE journal_entries ENABLE TRIGGER journal_entries_append_only');
      await dataSource.query('ALTER TABLE postings ENABLE TRIGGER postings_append_only');
    }
  };

  it('anchors the first entry to a fixed genesis', async () => {
    await post('chain-1', '10.00');

    const rows: { prev_hash: string; hash: string }[] = await dataSource.query(
      `SELECT prev_hash, hash FROM journal_entries ORDER BY sequence`,
    );

    expect(rows[0].prev_hash).toBe(GENESIS_HASH);
    expect(rows[0].hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('links each entry to the one before it', async () => {
    await post('chain-1', '10.00');
    await post('chain-2', '20.00');
    await post('chain-3', '30.00');

    const rows: { prev_hash: string; hash: string }[] = await dataSource.query(
      `SELECT prev_hash, hash FROM journal_entries ORDER BY sequence`,
    );

    expect(rows[1].prev_hash).toBe(rows[0].hash);
    expect(rows[2].prev_hash).toBe(rows[1].hash);
    expect(await verify()).toEqual({ entriesVerified: 3, breaks: [] });
  });

  it('detects an amount edited directly in the database', async () => {
    await post('chain-1', '10.00');
    await post('chain-2', '20.00');

    await tamper(
      `UPDATE postings SET amount_minor = 999999
        WHERE entry_id = (SELECT id FROM journal_entries ORDER BY sequence LIMIT 1)
          AND direction = 'CREDIT'`,
      [],
    );

    const result = await verify();

    expect(result.breaks).not.toHaveLength(0);
    expect(result.breaks[0].reason).toBe('CONTENT_ALTERED');
    expect(result.breaks[0].sequence).toBe(1);
  });

  it('detects an entry removed from the middle of the book', async () => {
    await post('chain-1', '10.00');
    await post('chain-2', '20.00');
    await post('chain-3', '30.00');

    const rows: { id: string }[] = await dataSource.query(
      `SELECT id FROM journal_entries ORDER BY sequence`,
    );

    // Everything that points at the entry has to go too, which is itself the
    // point: removing a row from a ledger is never a single delete.
    await tamper(`DELETE FROM postings WHERE entry_id = $1`, [rows[1].id]);
    await tamper(`DELETE FROM outbox_events WHERE entry_id = $1`, [rows[1].id]);
    await tamper(`DELETE FROM idempotency_records WHERE entry_id = $1`, [
      rows[1].id,
    ]);
    await tamper(`DELETE FROM journal_entries WHERE id = $1`, [rows[1].id]);

    const result = await verify();

    // The survivor still points at a predecessor that is no longer there.
    expect(result.breaks[0].reason).toBe('LINK_BROKEN');
  });
});
