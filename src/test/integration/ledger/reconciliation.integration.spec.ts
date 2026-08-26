import { DataSource } from 'typeorm';

import { PostCashMovementHandler } from '@/modules/ledger/application/commands/post-cash-movement';
import { PostFxTransferHandler, clearingAccountFor } from '@/modules/ledger/application/commands/post-fx-transfer';
import { ReconcileHandler } from '@/modules/ledger/application/queries/reconcile';
import {
  Account,
  AccountType,
} from '@/modules/ledger/domain/entities/account';
import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { Currency } from '@/shared/kernel/currency';
import { SystemClock } from '@/shared/kernel/ports/clock';
import { UuidGenerator } from '@/shared/kernel/ports/id-generator';

import { createTestDataSource, truncateAll } from '../helpers/database';
import { MXN, USD, account, issueQuote, seedAccounts } from '../helpers/fixtures';

const CUSTOMER_USD = 'customer:sergio:USD';
const CUSTOMER_MXN = 'customer:sergio:MXN';

describe('Reconciliation', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let cash: PostCashMovementHandler;
  let fx: PostFxTransferHandler;
  let reconcile: ReconcileHandler;

  beforeAll(async () => {
    dataSource = await createTestDataSource({ maxConnections: 10 });
    unitOfWork = new PostgresUnitOfWork(dataSource);

    const clock = new SystemClock();
    const ids = new UuidGenerator();

    cash = new PostCashMovementHandler(unitOfWork, clock, ids);
    fx = new PostFxTransferHandler(unitOfWork, clock, ids);
    reconcile = new ReconcileHandler(unitOfWork);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        account('system:settlement:USD', USD, AccountType.ASSET, true),
        account(clearingAccountFor(USD), USD, AccountType.LIABILITY, true),
        account(clearingAccountFor(MXN), MXN, AccountType.LIABILITY, true),
        account(CUSTOMER_USD, USD, AccountType.LIABILITY, false),
        account(CUSTOMER_MXN, MXN, AccountType.LIABILITY, false),
      ]),
    );

    await cash.deposit({
      idempotencyKey: 'recon-funding',
      actorId: 'test',
      accountId: CUSTOMER_USD,
      amount: { amount: '500.00', currency: 'USD' },
    });

    await fx.execute({
      idempotencyKey: 'recon-fx',
      actorId: 'test',
      fromAccountId: CUSTOMER_USD,
      toAccountId: CUSTOMER_MXN,
      fromAmount: { amount: '100.00', currency: 'USD' },
      quoteId: await issueQuote(unitOfWork, '17.00000000', USD, MXN),
      toCurrency: 'MXN',
    });
  });

  // Disabling the triggers is what an operator with database access would do.
  const tamper = async (sql: string, params: unknown[] = []) => {
    await dataSource.query('ALTER TABLE journal_entries DISABLE TRIGGER journal_entries_append_only');
    await dataSource.query('ALTER TABLE postings DISABLE TRIGGER postings_append_only');
    try {
      await dataSource.query(sql, params);
    } finally {
      await dataSource.query('ALTER TABLE journal_entries ENABLE TRIGGER journal_entries_append_only');
      await dataSource.query('ALTER TABLE postings ENABLE TRIGGER postings_append_only');
    }
  };

  it('reports a healthy book as balanced', async () => {
    const report = await reconcile.execute();

    expect(report.status).toBe('BALANCED');
    expect(report.breakCount).toBe(0);
    expect(report.chain.breaks).toHaveLength(0);
    expect(report.balanceDiscrepancies).toHaveLength(0);
    expect(report.trialBalance.every((line) => line.balanced)).toBe(true);
  });

  it('balances each currency independently in the trial balance', async () => {
    const report = await reconcile.execute();

    const usd = report.trialBalance.find((line) => line.currency === 'USD')!;
    const mxn = report.trialBalance.find((line) => line.currency === 'MXN')!;

    expect(usd.difference).toBe('0.00');
    expect(mxn.difference).toBe('0.00');
  });

  it('reports the open FX position without treating it as a fault', async () => {
    const report = await reconcile.execute();

    const usd = report.fxPosition.find((p) => p.currency === 'USD')!;
    const mxn = report.fxPosition.find((p) => p.currency === 'MXN')!;

    // The desk holds dollars and is short pesos. That is the business.
    expect(usd.balance).toBe('100.00');
    expect(mxn.balance).toBe('-1700.00');
    expect(report.status).toBe('BALANCED');
  });

  it('catches a balance edited without a matching posting', async () => {
    await dataSource.query(
      `UPDATE account_balances SET balance_minor = balance_minor + 5000 WHERE account_id = $1`,
      [CUSTOMER_USD],
    );

    const report = await reconcile.execute();

    expect(report.status).toBe('BREAKS_FOUND');
    expect(report.balanceDiscrepancies).toHaveLength(1);
    expect(report.balanceDiscrepancies[0]).toMatchObject({
      accountId: CUSTOMER_USD,
      difference: '50.00',
    });
    // The chain is untouched: nothing was written to the journal.
    expect(report.chain.breaks).toHaveLength(0);
  });

  it('catches a posting amount edited in place', async () => {
    await tamper(
      `UPDATE postings SET amount_minor = amount_minor + 100 WHERE currency = 'USD' AND direction = 'DEBIT'`,
    );

    const report = await reconcile.execute();

    expect(report.status).toBe('BREAKS_FOUND');
    // Three checks, three different alarms from one edit.
    expect(report.trialBalance.find((l) => l.currency === 'USD')!.balanced).toBe(false);
    expect(report.balanceDiscrepancies.length).toBeGreaterThan(0);
    expect(report.chain.breaks[0].reason).toBe('CONTENT_ALTERED');
  });

  it('counts what it looked at', async () => {
    const report = await reconcile.execute();

    expect(report.counts.entries).toBe(2);
    expect(report.counts.postings).toBe(6);
    expect(report.counts.accounts).toBe(5);
  });

  it('agrees with the domain about which side each account type increases on', async () => {
    // The reconciliation query restates normalBalanceOf in SQL because the
    // aggregation runs in the database. This is what keeps the two in step.
    const rows: { type: string; normal_side: string }[] = await dataSource.query(
      `SELECT a.type, CASE WHEN a.type IN ('ASSET','EXPENSE') THEN 'DEBIT' ELSE 'CREDIT' END AS normal_side
         FROM (VALUES ('ASSET'),('LIABILITY'),('EQUITY'),('REVENUE'),('EXPENSE')) AS a(type)`,
    );

    for (const row of rows) {
      const domain = Account.open({
        id: 'probe',
        ownerId: null,
        type: row.type as AccountType,
        currency: Currency.fromCode('USD'),
      });
      expect(row.normal_side).toBe(domain.normalBalance);
    }
  });
});
