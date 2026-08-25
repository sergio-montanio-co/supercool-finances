import { DataSource, QueryRunner } from 'typeorm';

import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { EntryType } from '@/modules/ledger/domain/entities/journal-entry';
import { Direction } from '@/modules/ledger/domain/value-objects/direction';
import { Money } from '@/shared/kernel/money';

import { createTestDataSource, truncateAll } from '../helpers/database';
import {
  CHECK_VIOLATION,
  captureError,
  RejectionError,
} from '../helpers/assertions';
import {
  MXN,
  USD,
  account,
  entryId,
  fxTransfer,
  seedAccounts,
} from '../helpers/fixtures';

const CASH_USD = 'customer:cash:USD';
const REVENUE_USD = 'system:revenue:USD';
const CLEARING_USD = 'system:fx_clearing:USD';
const CLEARING_MXN = 'system:fx_clearing:MXN';
const CASH_MXN = 'customer:cash:MXN';

/**
 * These specs deliberately bypass the domain entity and write postings with raw
 * SQL: `JournalEntry.create` refuses to build an unbalanced or single-posting
 * entry, so the only way to prove the database is a second line of defence is to
 * attack it directly.
 */
describe('Persistence — Database invariants', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    unitOfWork = new PostgresUnitOfWork(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        account(CASH_USD, USD),
        account(REVENUE_USD, USD),
        account(CLEARING_USD, USD),
        account(CLEARING_MXN, MXN),
        account(CASH_MXN, MXN),
      ]),
    );
  });

  const insertEntry = (runner: QueryRunner, id: string): Promise<unknown> =>
    runner.query(
      `INSERT INTO journal_entries (id, type, occurred_at, actor_id)
             VALUES ($1, $2, now(), $3)`,
      [id, EntryType.TRANSFER, 'actor-1'],
    );

  const insertPosting = (
    runner: QueryRunner,
    id: string,
    accountId: string,
    direction: string,
    amountMinor: string,
    currency: string,
    position: number,
  ): Promise<unknown> =>
    runner.query(
      `INSERT INTO postings (entry_id, account_id, direction, amount_minor, currency, position)
             VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, accountId, direction, amountMinor, currency, position],
    );

  it('accepts unbalanced postings on INSERT and only rejects them at COMMIT', async () => {
    const id = entryId();
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    let commitError: RejectionError | undefined;
    try {
      await insertEntry(runner, id);
      await insertPosting(
        runner,
        id,
        CASH_USD,
        Direction.DEBIT,
        '10000',
        'USD',
        0,
      );
      await insertPosting(
        runner,
        id,
        REVENUE_USD,
        Direction.CREDIT,
        '9000',
        'USD',
        1,
      );

      // The imbalance is already on disk inside the transaction: the
      // deferred constraint has not run yet.
      const staged = (await runner.query(
        `SELECT count(*)::text AS count FROM postings WHERE entry_id = $1`,
        [id],
      )) as { count: string }[];
      expect(Number(staged[0].count)).toBe(2);

      commitError = await captureError(() => runner.commitTransaction());
    } finally {
      await runner.release();
    }

    expect(commitError.code).toBe(CHECK_VIOLATION);
    expect(commitError.message).toContain('does not balance');

    const persisted: { count: string }[] = await dataSource.query(
      `SELECT count(*)::text AS count FROM postings WHERE entry_id = $1`,
      [id],
    );
    expect(Number(persisted[0].count)).toBe(0);
  });

  it('rejects a journal entry that carries a single posting', async () => {
    const id = entryId();
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    let commitError: RejectionError | undefined;
    try {
      await insertEntry(runner, id);
      await insertPosting(
        runner,
        id,
        CASH_USD,
        Direction.DEBIT,
        '10000',
        'USD',
        0,
      );

      commitError = await captureError(() => runner.commitTransaction());
    } finally {
      await runner.release();
    }

    expect(commitError.code).toBe(CHECK_VIOLATION);
    expect(commitError.message).toContain('1 posting(s)');

    const entries: { count: string }[] = await dataSource.query(
      `SELECT count(*)::text AS count FROM journal_entries WHERE id = $1`,
      [id],
    );
    expect(Number(entries[0].count)).toBe(0);
  });

  it('accepts a four-posting FX entry that balances in each currency', async () => {
    const entry = fxTransfer({
      fromAccountId: CASH_USD,
      fromClearingId: CLEARING_USD,
      toClearingId: CLEARING_MXN,
      toAccountId: CASH_MXN,
      fromAmount: Money.fromDecimalString('100.00', USD),
      toAmount: Money.fromDecimalString('1700.00', MXN),
    });

    await unitOfWork.withTransaction((context) =>
      context.journal.append(entry),
    );

    const reloaded = await unitOfWork.withTransaction((context) =>
      context.journal.findById(entry.id),
    );

    expect(reloaded).not.toBeNull();
    expect(reloaded!.postings).toHaveLength(4);
    expect(reloaded!.isMultiCurrency).toBe(true);
    expect(reloaded!.totalDebitsIn(USD).toDecimalString()).toBe('100.00');
    expect(reloaded!.totalCreditsIn(USD).toDecimalString()).toBe('100.00');
    expect(reloaded!.totalDebitsIn(MXN).toDecimalString()).toBe('1700.00');
    expect(reloaded!.totalCreditsIn(MXN).toDecimalString()).toBe('1700.00');
    expect(reloaded!.metadata.exchangeRate?.from.code).toBe('USD');
    expect(reloaded!.metadata.exchangeRate?.to.code).toBe('MXN');
  });
});
