import { DataSource } from 'typeorm';

import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { UnknownAccountError } from '@/modules/ledger/domain/errors';
import { AccountType } from '@/modules/ledger/domain/entities/account';
import { Money } from '@/shared/kernel/money';

import { createTestDataSource, truncateAll } from '../helpers/database';
import { captureError } from '../helpers/assertions';
import {
  USD,
  account,
  balancedTransfer,
  deltasFor,
  seedAccounts,
} from '../helpers/fixtures';

const CASH_USD = 'customer:cash:USD';
const REVENUE_USD = 'system:revenue:USD';

describe('Persistence — Balances', () => {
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
  });

  it('keeps the materialized balance equal to the balance recomputed from postings', async () => {
    const cash = account(CASH_USD, USD, AccountType.ASSET);
    const revenue = account(REVENUE_USD, USD, AccountType.REVENUE);
    const accounts = new Map([
      [cash.id, cash],
      [revenue.id, revenue],
    ]);

    const amounts = ['100.00', '25.50', '4.99'];

    await unitOfWork.withTransaction(async (context) => {
      await seedAccounts(context, [cash, revenue]);

      for (const amount of amounts) {
        const entry = balancedTransfer({
          debitAccountId: cash.id,
          creditAccountId: revenue.id,
          amount: Money.fromDecimalString(amount, USD),
        });

        await context.balances.lockAndRead(entry.involvedAccountIds());
        await context.journal.append(entry);
        await context.balances.applyDeltas(deltasFor(entry, accounts));
      }
    });

    const { materialized, recomputed } = await unitOfWork.withTransaction(
      async (context) => ({
        materialized: new Map([
          [cash.id, await context.balances.read(cash.id)],
          [revenue.id, await context.balances.read(revenue.id)],
        ]),
        recomputed: new Map([
          [cash.id, await context.balances.recomputeFromPostings(cash.id)],
          [
            revenue.id,
            await context.balances.recomputeFromPostings(revenue.id),
          ],
        ]),
      }),
    );

    // Both accounts hold their normal balance, so each ends at the gross total.
    expect(materialized.get(cash.id)!.toDecimalString()).toBe('130.49');
    expect(materialized.get(revenue.id)!.toDecimalString()).toBe('130.49');

    for (const accountId of [cash.id, revenue.id]) {
      expect(
        materialized.get(accountId)!.equals(recomputed.get(accountId)!),
      ).toBe(true);
    }
  });

  it('throws when lockAndRead is asked for an account that does not exist', async () => {
    const cash = account(CASH_USD, USD);

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [cash]),
    );

    const error = await captureError(() =>
      unitOfWork.withTransaction((context) =>
        context.balances.lockAndRead([cash.id, 'customer:ghost:USD']),
      ),
    );

    expect(error).toBeInstanceOf(UnknownAccountError);
    expect(error.code).toBe('UNKNOWN_ACCOUNT');
    expect(error.message).toContain('customer:ghost:USD');
  });
});
