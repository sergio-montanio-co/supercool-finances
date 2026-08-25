import { DataSource } from 'typeorm';

import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { Money } from '@/shared/kernel/money';

import {
  createTestDataSource,
  inTransaction,
  truncateAll,
} from '../helpers/database';
import { CHECK_VIOLATION, captureError } from '../helpers/assertions';
import {
  USD,
  account,
  balancedTransfer,
  seedAccounts,
} from '../helpers/fixtures';

describe('Persistence — Append-only', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let entryIdUnderTest: string;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    unitOfWork = new PostgresUnitOfWork(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);

    const cash = account('customer:cash:USD', USD);
    const revenue = account('system:revenue:USD', USD);
    const entry = balancedTransfer({
      debitAccountId: cash.id,
      creditAccountId: revenue.id,
      amount: Money.fromDecimalString('100.00', USD),
    });
    entryIdUnderTest = entry.id;

    await unitOfWork.withTransaction(async (context) => {
      await seedAccounts(context, [cash, revenue]);
      await context.journal.append(entry);
    });
  });

  /** Raw SQL on purpose: the repositories expose no update/delete to call. */
  const runRaw = (sql: string, parameters: unknown[]): Promise<unknown> =>
    inTransaction(dataSource, (runner) => runner.query(sql, parameters));

  it('rejects an UPDATE on journal_entries at the database level', async () => {
    const error = await captureError(() =>
      runRaw(`UPDATE journal_entries SET actor_id = $1 WHERE id = $2`, [
        'tampered-actor',
        entryIdUnderTest,
      ]),
    );

    expect(error.code).toBe(CHECK_VIOLATION);
    expect(error.message).toContain('append-only');

    const rows: { actor_id: string }[] = await dataSource.query(
      `SELECT actor_id FROM journal_entries WHERE id = $1`,
      [entryIdUnderTest],
    );
    expect(rows[0].actor_id).toBe('actor-1');
  });

  it('rejects a DELETE on postings at the database level', async () => {
    const error = await captureError(() =>
      runRaw(`DELETE FROM postings WHERE entry_id = $1`, [entryIdUnderTest]),
    );

    expect(error.code).toBe(CHECK_VIOLATION);
    expect(error.message).toContain('append-only');

    const rows: { count: string }[] = await dataSource.query(
      `SELECT count(*)::text AS count FROM postings WHERE entry_id = $1`,
      [entryIdUnderTest],
    );
    expect(Number(rows[0].count)).toBe(2);
  });
});
