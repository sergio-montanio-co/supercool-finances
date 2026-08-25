import type { Pool } from 'pg';
import { DataSource } from 'typeorm';

import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { Money } from '@/shared/kernel/money';

import {
  LEDGER_TABLES,
  countRows,
  createTestDataSource,
  truncateAll,
} from '../helpers/database';
import { captureError } from '../helpers/assertions';
import {
  USD,
  account,
  balancedTransfer,
  seedAccounts,
} from '../helpers/fixtures';

class BusinessRuleError extends Error {
  constructor() {
    super('a rule rejected this movement');
  }
}

/**
 * The pool is capped at a single connection: any connection the unit of work
 * forgets to release makes the *next* transaction impossible, which turns a leak
 * into a hard failure instead of a slow drift.
 */
const POOL_SIZE = 1;

describe('Persistence — Unit of Work', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let pool: Pool;

  beforeAll(async () => {
    dataSource = await createTestDataSource({ maxConnections: POOL_SIZE });
    unitOfWork = new PostgresUnitOfWork(dataSource);
    pool = (dataSource.driver as unknown as { master: Pool }).master;
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);
  });

  it('leaves no trace in any table when the work throws', async () => {
    const cash = account('customer:cash:USD', USD);
    const revenue = account('system:revenue:USD', USD);

    const error = await captureError(() =>
      unitOfWork.withTransaction(async (context) => {
        await seedAccounts(context, [cash, revenue]);
        await context.journal.append(
          balancedTransfer({
            debitAccountId: cash.id,
            creditAccountId: revenue.id,
            amount: Money.fromDecimalString('250.00', USD),
          }),
        );

        throw new BusinessRuleError();
      }),
    );

    expect(error).toBeInstanceOf(BusinessRuleError);

    for (const table of LEDGER_TABLES) {
      await expect(countRows(dataSource, table)).resolves.toBe(0);
    }
  });

  it('returns the connection to the pool when the work throws', async () => {
    await captureError(() =>
      unitOfWork.withTransaction(async (context) => {
        await seedAccounts(context, [account('customer:cash:USD', USD)]);
        throw new BusinessRuleError();
      }),
    );

    expect(pool.waitingCount).toBe(0);
    expect(pool.idleCount).toBe(pool.totalCount);

    // With a one-connection pool this only completes if the failed
    // transaction gave its connection back.
    const settled = account('customer:settled:USD', USD);
    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [settled]),
    );

    const stored = await unitOfWork.withTransaction((context) =>
      context.accounts.findById(settled.id),
    );
    expect(stored?.id).toBe(settled.id);
    expect(await countRows(dataSource, 'accounts')).toBe(1);
  });
});
