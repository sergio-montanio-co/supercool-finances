import { DataSource } from 'typeorm';

import { PostCashMovementHandler } from '@/modules/ledger/application/commands/post-cash-movement';
import {
  PostFxTransferHandler,
  clearingAccountFor,
} from '@/modules/ledger/application/commands/post-fx-transfer';
import { PostTransferHandler } from '@/modules/ledger/application/commands/post-transfer';
import { ReverseEntryHandler } from '@/modules/ledger/application/commands/reverse-entry';
import { GetBalanceHandler } from '@/modules/ledger/application/queries/get-balance';
import { GetStatementHandler } from '@/modules/ledger/application/queries/get-statement';
import { AccountType } from '@/modules/ledger/domain/entities/account';
import {
  EntryAlreadyReversedError,
  EntryNotFoundError,
  InsufficientFundsError,
} from '@/modules/ledger/domain/errors';
import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { SystemClock } from '@/shared/kernel/ports/clock';
import { UuidGenerator } from '@/shared/kernel/ports/id-generator';

import { createTestDataSource, truncateAll } from '../helpers/database';
import { MXN, USD, account, issueQuote, seedAccounts } from '../helpers/fixtures';

const SETTLEMENT_USD = 'system:settlement:USD';
const CUSTOMER_USD = 'customer:sergio:USD';
const CUSTOMER_MXN = 'customer:sergio:MXN';
const MERCHANT_USD = 'customer:merchant:USD';

describe('Ledger use cases', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let cash: PostCashMovementHandler;
  let transfer: PostTransferHandler;
  let fx: PostFxTransferHandler;
  let reverse: ReverseEntryHandler;
  let getBalance: GetBalanceHandler;
  let getStatement: GetStatementHandler;

  beforeAll(async () => {
    dataSource = await createTestDataSource({ maxConnections: 10 });
    unitOfWork = new PostgresUnitOfWork(dataSource);

    const clock = new SystemClock();
    const ids = new UuidGenerator();

    cash = new PostCashMovementHandler(unitOfWork, clock, ids);
    transfer = new PostTransferHandler(unitOfWork, clock, ids);
    fx = new PostFxTransferHandler(unitOfWork, clock, ids);
    reverse = new ReverseEntryHandler(unitOfWork, clock, ids);
    getBalance = new GetBalanceHandler(unitOfWork);
    getStatement = new GetStatementHandler(unitOfWork);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        // Settlement is an asset: real cash the bank holds.
        account(SETTLEMENT_USD, USD, AccountType.ASSET, true),
        // Clearing accounts are liabilities: what the FX desk is holding on
        // each side of an exchange, not cash the bank owns.
        account(clearingAccountFor(USD), USD, AccountType.LIABILITY, true),
        account(clearingAccountFor(MXN), MXN, AccountType.LIABILITY, true),
        account(CUSTOMER_USD, USD, AccountType.LIABILITY, false),
        account(CUSTOMER_MXN, MXN, AccountType.LIABILITY, false),
        account(MERCHANT_USD, USD, AccountType.LIABILITY, false),
      ]),
    );
  });

  const fund = (accountId: string, amount: string, key = `fund-${accountId}`) =>
    cash.deposit({
      idempotencyKey: key,
      actorId: 'test',
      accountId,
      amount: { amount, currency: 'USD' },
    });

  describe('deposits and withdrawals', () => {
    it('credits the customer and debits settlement on a deposit', async () => {
      const deposited = await fund(CUSTOMER_USD, '250.00');

      expect(deposited.result.balance).toBe('250.00');
      // The bank now holds the cash and owes it to the customer.
      const settlement = await getBalance.execute({ accountId: SETTLEMENT_USD });
      expect(settlement.balance).toBe('250.00');
    });

    it('mirrors the movement on a withdrawal', async () => {
      await fund(CUSTOMER_USD, '250.00');

      const withdrawn = await cash.withdraw({
        idempotencyKey: 'withdraw-1',
        actorId: 'test',
        accountId: CUSTOMER_USD,
        amount: { amount: '100.00', currency: 'USD' },
      });

      expect(withdrawn.result.balance).toBe('150.00');
      expect((await getBalance.execute({ accountId: SETTLEMENT_USD })).balance).toBe('150.00');
    });

    it('refuses a withdrawal beyond the balance', async () => {
      await fund(CUSTOMER_USD, '10.00');

      await expect(
        cash.withdraw({
          idempotencyKey: 'withdraw-too-much',
          actorId: 'test',
          accountId: CUSTOMER_USD,
          amount: { amount: '10.01', currency: 'USD' },
        }),
      ).rejects.toThrow(InsufficientFundsError);

      expect((await getBalance.execute({ accountId: CUSTOMER_USD })).balance).toBe('10.00');
    });
  });

  describe('cross-currency transfers', () => {
    it('converts at the given rate and leaves the desk holding a position', async () => {
      await fund(CUSTOMER_USD, '500.00');

      const moved = await fx.execute({
        idempotencyKey: 'fx-1',
        actorId: 'test',
        fromAccountId: CUSTOMER_USD,
        toAccountId: CUSTOMER_MXN,
        fromAmount: { amount: '100.00', currency: 'USD' },
        quoteId: await issueQuote(unitOfWork, '17.00000000', USD, MXN),
        toCurrency: 'MXN',
      });

      // The received amount is computed here, never supplied by the caller.
      expect(moved.result.received).toEqual({ amount: '1700.00', currency: 'MXN' });

      expect((await getBalance.execute({ accountId: CUSTOMER_USD })).balance).toBe('400.00');
      expect((await getBalance.execute({ accountId: CUSTOMER_MXN })).balance).toBe('1700.00');

      // The two clearing legs do not cancel: they are different units, and
      // that open position is the bank's FX exposure.
      expect((await getBalance.execute({ accountId: clearingAccountFor(USD) })).balance).toBe('100.00');
      expect((await getBalance.execute({ accountId: clearingAccountFor(MXN) })).balance).toBe('-1700.00');
    });

    it('balances each currency block independently in the database', async () => {
      await fund(CUSTOMER_USD, '500.00');
      await fx.execute({
        idempotencyKey: 'fx-2',
        actorId: 'test',
        fromAccountId: CUSTOMER_USD,
        toAccountId: CUSTOMER_MXN,
        fromAmount: { amount: '100.00', currency: 'USD' },
        quoteId: await issueQuote(unitOfWork, '17.00000000', USD, MXN),
        toCurrency: 'MXN',
      });

      const rows: { currency: string; difference: string }[] = await dataSource.query(
        `SELECT currency,
                SUM(CASE WHEN direction = 'DEBIT' THEN amount_minor
                         ELSE -amount_minor END)::text AS difference
           FROM postings
          GROUP BY currency`,
      );

      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row.difference).toBe('0');
    });
  });

  describe('reversals', () => {
    it('restores the balances without touching the original entry', async () => {
      await fund(CUSTOMER_USD, '100.00');

      const sent = await transfer.execute({
        idempotencyKey: 'to-reverse',
        actorId: 'test',
        fromAccountId: CUSTOMER_USD,
        toAccountId: MERCHANT_USD,
        amount: { amount: '40.00', currency: 'USD' },
      });

      await reverse.execute({
        idempotencyKey: 'reversal-1',
        actorId: 'test',
        entryId: sent.result.entryId,
        reason: 'customer disputed the charge',
      });

      expect((await getBalance.execute({ accountId: CUSTOMER_USD })).balance).toBe('100.00');
      expect((await getBalance.execute({ accountId: MERCHANT_USD })).balance).toBe('0.00');

      // History is not rewritten: the original is still there, plus its correction.
      const statement = await getStatement.execute({ accountId: MERCHANT_USD });
      expect(statement).toHaveLength(2);
    });

    it('refuses to reverse the same entry twice', async () => {
      await fund(CUSTOMER_USD, '100.00');
      const sent = await transfer.execute({
        idempotencyKey: 'to-reverse-once',
        actorId: 'test',
        fromAccountId: CUSTOMER_USD,
        toAccountId: MERCHANT_USD,
        amount: { amount: '10.00', currency: 'USD' },
      });

      await reverse.execute({
        idempotencyKey: 'reversal-a',
        actorId: 'test',
        entryId: sent.result.entryId,
        reason: 'first',
      });

      await expect(
        reverse.execute({
          idempotencyKey: 'reversal-b',
          actorId: 'test',
          entryId: sent.result.entryId,
          reason: 'second',
        }),
      ).rejects.toThrow(EntryAlreadyReversedError);
    });

    it('is refused when the counterparty has already spent the funds', async () => {
      await fund(CUSTOMER_USD, '50.00');
      const sent = await transfer.execute({
        idempotencyKey: 'spend-then-reverse',
        actorId: 'test',
        fromAccountId: CUSTOMER_USD,
        toAccountId: MERCHANT_USD,
        amount: { amount: '50.00', currency: 'USD' },
      });

      await cash.withdraw({
        idempotencyKey: 'merchant-cashes-out',
        actorId: 'test',
        accountId: MERCHANT_USD,
        amount: { amount: '50.00', currency: 'USD' },
      });

      await expect(
        reverse.execute({
          idempotencyKey: 'reversal-too-late',
          actorId: 'test',
          entryId: sent.result.entryId,
          reason: 'disputed after the funds moved on',
        }),
      ).rejects.toThrow(InsufficientFundsError);
    });

    it('rejects a reversal of an entry that does not exist', async () => {
      await expect(
        reverse.execute({
          idempotencyKey: 'reversal-missing',
          actorId: 'test',
          entryId: 'a2f0e9f6-0000-4000-8000-000000000009',
          reason: 'nothing to undo',
        }),
      ).rejects.toThrow(EntryNotFoundError);
    });
  });

  describe('statement', () => {
    it('shows the side the account was on and who it faced', async () => {
      await fund(CUSTOMER_USD, '100.00');
      await transfer.execute({
        idempotencyKey: 'statement-1',
        actorId: 'test',
        fromAccountId: CUSTOMER_USD,
        toAccountId: MERCHANT_USD,
        amount: { amount: '25.00', currency: 'USD' },
      });

      const lines = await getStatement.execute({ accountId: CUSTOMER_USD });

      expect(lines).toHaveLength(2);
      const outgoing = lines.find((line) => line.direction === 'DEBIT')!;
      expect(outgoing.amount).toBe('25.00');
      expect(outgoing.counterparties).toEqual([MERCHANT_USD]);
    });

    it('clamps an unbounded page size instead of trusting the caller', async () => {
      await fund(CUSTOMER_USD, '100.00');

      const lines = await getStatement.execute({
        accountId: CUSTOMER_USD,
        limit: 10_000,
      });

      expect(lines.length).toBeLessThanOrEqual(200);
    });
  });
});
