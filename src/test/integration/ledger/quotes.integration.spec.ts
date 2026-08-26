import { DataSource } from 'typeorm';

import { PostCashMovementHandler } from '@/modules/ledger/application/commands/post-cash-movement';
import {
  PostFxTransferHandler,
  clearingAccountFor,
} from '@/modules/ledger/application/commands/post-fx-transfer';
import { RequestQuoteHandler } from '@/modules/ledger/application/commands/request-quote';
import { GetBalanceHandler } from '@/modules/ledger/application/queries/get-balance';
import { AccountType } from '@/modules/ledger/domain/entities/account';
import {
  InsufficientFundsError,
  QuoteAlreadyUsedError,
  QuoteCurrencyMismatchError,
  QuoteExpiredError,
  QuoteNotFoundError,
  SameCurrencyQuoteError,
  UnsupportedCurrencyPairError,
} from '@/modules/ledger/domain/errors';
import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { FixedTableRateProvider } from '@/modules/ledger/infrastructure/pricing/fixed-table.rate-provider';
import { SystemClock } from '@/shared/kernel/ports/clock';
import { UuidGenerator } from '@/shared/kernel/ports/id-generator';

import {
  countRows,
  createTestDataSource,
  truncateAll,
} from '../helpers/database';
import {
  MXN,
  USD,
  account,
  issueQuote,
  seedAccounts,
} from '../helpers/fixtures';

const SETTLEMENT_USD = 'system:settlement:USD';
const CUSTOMER_USD = 'customer:sergio:USD';
const CUSTOMER_MXN = 'customer:sergio:MXN';

const QUOTE_TTL_SECONDS = 300;
const UNKNOWN_QUOTE = '00000000-0000-4000-8000-0000000000ff';

describe('FX quotes', () => {
  let dataSource: DataSource;
  let unitOfWork: PostgresUnitOfWork;
  let cash: PostCashMovementHandler;
  let fx: PostFxTransferHandler;
  let quotes: RequestQuoteHandler;
  let getBalance: GetBalanceHandler;

  beforeAll(async () => {
    // Enough connections that two transfers genuinely overlap.
    dataSource = await createTestDataSource({ maxConnections: 10 });
    unitOfWork = new PostgresUnitOfWork(dataSource);

    const clock = new SystemClock();
    const ids = new UuidGenerator();

    cash = new PostCashMovementHandler(unitOfWork, clock, ids);
    fx = new PostFxTransferHandler(unitOfWork, clock, ids);
    quotes = new RequestQuoteHandler(
      unitOfWork,
      new FixedTableRateProvider(),
      clock,
      ids,
      QUOTE_TTL_SECONDS,
    );
    getBalance = new GetBalanceHandler(unitOfWork);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        account(SETTLEMENT_USD, USD, AccountType.ASSET, true),
        account(clearingAccountFor(USD), USD, AccountType.LIABILITY, true),
        account(clearingAccountFor(MXN), MXN, AccountType.LIABILITY, true),
        account(CUSTOMER_USD, USD, AccountType.LIABILITY, false),
        account(CUSTOMER_MXN, MXN, AccountType.LIABILITY, false),
      ]),
    );

    await cash.deposit({
      idempotencyKey: 'quotes-funding',
      actorId: 'test',
      accountId: CUSTOMER_USD,
      amount: { amount: '500.00', currency: 'USD' },
    });
  });

  const consumptionOf = async (quoteId: string) => {
    const rows: {
      consumed_at: Date | null;
      consumed_by_entry: string | null;
    }[] = await dataSource.query(
      `SELECT consumed_at, consumed_by_entry FROM fx_quotes WHERE id = $1`,
      [quoteId],
    );
    return rows[0];
  };

  const transfer = (quoteId: string, key: string, amount = '100.00') =>
    fx.execute({
      idempotencyKey: key,
      actorId: 'test',
      fromAccountId: CUSTOMER_USD,
      toAccountId: CUSTOMER_MXN,
      fromAmount: { amount, currency: 'USD' },
      quoteId,
      toCurrency: 'MXN',
    });

  describe('issuing', () => {
    it('stores a live quote and reports how long it has left', async () => {
      const issued = await quotes.execute({
        fromCurrency: 'USD',
        toCurrency: 'MXN',
      });

      expect(issued.rate).toBe('17.05000000');
      expect(issued.expiresInSeconds).toBe(QUOTE_TTL_SECONDS);
      expect(Date.parse(issued.expiresAt) - Date.parse(issued.quotedAt)).toBe(
        QUOTE_TTL_SECONDS * 1000,
      );

      const stored = await unitOfWork.withTransaction((context) =>
        context.quotes.findById(issued.quoteId),
      );

      expect(stored?.rate.toDecimalString()).toBe(issued.rate);
      expect(stored?.isConsumed).toBe(false);
    });

    // A price is a fresh promise, so quoting is deliberately not idempotent.
    it('issues a distinct quote every time it is asked', async () => {
      const first = await quotes.execute({
        fromCurrency: 'USD',
        toCurrency: 'MXN',
      });
      const second = await quotes.execute({
        fromCurrency: 'USD',
        toCurrency: 'MXN',
      });

      expect(second.quoteId).not.toBe(first.quoteId);
      expect(await countRows(dataSource, 'fx_quotes')).toBe(2);
    });

    it('refuses a pair it has no price for', async () => {
      await expect(
        quotes.execute({ fromCurrency: 'MXN', toCurrency: 'JPY' }),
      ).rejects.toThrow(UnsupportedCurrencyPairError);

      expect(await countRows(dataSource, 'fx_quotes')).toBe(0);
    });

    it('refuses to quote a currency against itself', async () => {
      await expect(
        quotes.execute({ fromCurrency: 'USD', toCurrency: 'USD' }),
      ).rejects.toThrow(SameCurrencyQuoteError);
    });
  });

  describe('spending', () => {
    it('prices the entry from the quote and marks it spent by that entry', async () => {
      const issued = await quotes.execute({
        fromCurrency: 'USD',
        toCurrency: 'MXN',
      });

      const posted = await transfer(issued.quoteId, 'fx-quoted');

      expect(posted.result.rate).toBe('17.05000000');
      expect(posted.result.received).toEqual({
        amount: '1705.00',
        currency: 'MXN',
      });
      expect(posted.result.quoteId).toBe(issued.quoteId);

      const consumption = await consumptionOf(issued.quoteId);
      expect(consumption.consumed_at).not.toBeNull();
      expect(consumption.consumed_by_entry).toBe(posted.result.entryId);
    });

    it('refuses a second transfer against a spent quote', async () => {
      const quoteId = await issueQuote(unitOfWork, '17.00000000', USD, MXN);

      await transfer(quoteId, 'fx-first');

      await expect(transfer(quoteId, 'fx-second')).rejects.toThrow(
        QuoteAlreadyUsedError,
      );

      // The refusal is not cosmetic: the money moved once.
      expect(
        (await getBalance.execute({ accountId: CUSTOMER_MXN })).balance,
      ).toBe('1700.00');
      expect(await countRows(dataSource, 'journal_entries')).toBe(2);
    });

    it('refuses an expired quote', async () => {
      const quotedAt = new Date(Date.now() - 10 * 60 * 1000);
      const quoteId = await issueQuote(unitOfWork, '17.00000000', USD, MXN, {
        quotedAt,
        ttlMs: 60_000,
      });

      await expect(transfer(quoteId, 'fx-expired')).rejects.toThrow(
        QuoteExpiredError,
      );

      // Refused, not consumed: dead is not the same as spent.
      expect((await consumptionOf(quoteId)).consumed_at).toBeNull();
    });

    it('refuses a quote priced for another pair', async () => {
      const quoteId = await issueQuote(unitOfWork, '0.05865103', MXN, USD);

      await expect(transfer(quoteId, 'fx-inverted')).rejects.toThrow(
        QuoteCurrencyMismatchError,
      );
    });

    it('refuses a quote that does not exist', async () => {
      await expect(transfer(UNKNOWN_QUOTE, 'fx-unknown')).rejects.toThrow(
        QuoteNotFoundError,
      );
    });

    // Consumption is part of the transfer's transaction, not a step beside it.
    it('leaves the quote unspent when the transfer is rejected', async () => {
      const quoteId = await issueQuote(unitOfWork, '17.00000000', USD, MXN);

      await expect(transfer(quoteId, 'fx-too-much', '900.00')).rejects.toThrow(
        InsufficientFundsError,
      );

      expect((await consumptionOf(quoteId)).consumed_at).toBeNull();

      // And it is still usable afterwards, which is the point of rolling back.
      await expect(
        transfer(quoteId, 'fx-retry', '100.00'),
      ).resolves.toBeDefined();
    });

    // A replay returns the stored response before the quote is ever read.
    it('replays a retried key against an already spent quote', async () => {
      const quoteId = await issueQuote(unitOfWork, '17.00000000', USD, MXN);

      const first = await transfer(quoteId, 'fx-replay');
      const retry = await transfer(quoteId, 'fx-replay');

      expect(retry.replayed).toBe(true);
      expect(retry.result.entryId).toBe(first.result.entryId);
      expect(await countRows(dataSource, 'journal_entries')).toBe(2);
    });
  });

  describe('under concurrency', () => {
    it('lets exactly one of two racing transfers spend a quote', async () => {
      const quoteId = await issueQuote(unitOfWork, '17.00000000', USD, MXN);

      const results = await Promise.allSettled([
        transfer(quoteId, 'race-a'),
        transfer(quoteId, 'race-b'),
      ]);

      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const failed = results.filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );

      expect(succeeded).toHaveLength(1);
      expect(failed).toHaveLength(1);
      expect(failed[0].reason).toBeInstanceOf(QuoteAlreadyUsedError);

      // One deposit plus one transfer: the loser left nothing behind.
      expect(await countRows(dataSource, 'journal_entries')).toBe(2);
      expect(
        (await getBalance.execute({ accountId: CUSTOMER_MXN })).balance,
      ).toBe('1700.00');
    });
  });
});
