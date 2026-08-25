import { DataSource } from 'typeorm';

import { PostTransferHandler } from '@/modules/ledger/application/commands/post-transfer';
import { InsufficientFundsError } from '@/modules/ledger/domain/errors';
import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { AccountType } from '@/modules/ledger/domain/entities/account';
import { SystemClock } from '@/shared/kernel/ports/clock';
import { UuidGenerator } from '@/shared/kernel/ports/id-generator';
import { Money } from '@/shared/kernel/money';

import {
  countRows,
  createTestDataSource,
  truncateAll,
} from '../helpers/database';
import { USD, account, seedAccounts } from '../helpers/fixtures';

const SETTLEMENT = 'system:settlement:USD';
const CUSTOMER = 'customer:sergio:USD';
const MERCHANT = 'customer:merchant:USD';

describe('Transfers under concurrency', () => {
  let dataSource: DataSource;
  let handler: PostTransferHandler;

  beforeAll(async () => {
    // Enough connections that the transactions genuinely overlap; with a pool
    // of one this suite would pass without proving anything.
    dataSource = await createTestDataSource({ maxConnections: 25 });
    handler = new PostTransferHandler(
      new PostgresUnitOfWork(dataSource),
      new SystemClock(),
      new UuidGenerator(),
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);

    await new PostgresUnitOfWork(dataSource).withTransaction((context) =>
      seedAccounts(context, [
        // The bank's own account is allowed to go negative: that is where its
        // position lives. A customer account is not.
        account(SETTLEMENT, USD, AccountType.ASSET, true),
        account(CUSTOMER, USD, AccountType.LIABILITY, false),
        account(MERCHANT, USD, AccountType.LIABILITY, false),
      ]),
    );

    // Fund the customer through the real use case rather than by writing rows,
    // so the starting state is one the system could actually reach.
    await handler.execute({
      idempotencyKey: 'seed-funding',
      actorId: 'test',
      fromAccountId: SETTLEMENT,
      toAccountId: CUSTOMER,
      amount: { amount: '100.00', currency: 'USD' },
    });
  });

  const transferOne = (index: number) =>
    handler.execute({
      idempotencyKey: `concurrent-${index}`,
      actorId: 'test',
      fromAccountId: CUSTOMER,
      toAccountId: MERCHANT,
      amount: { amount: '1.00', currency: 'USD' },
    });

  const balanceOf = async (accountId: string): Promise<string> => {
    const rows: { balance_minor: string; currency: string }[] =
      await dataSource.query(
        `SELECT balance_minor, currency FROM account_balances WHERE account_id = $1`,
        [accountId],
      );
    return Money.fromMinorUnits(
      BigInt(rows[0].balance_minor),
      USD,
    ).toDecimalString();
  };

  it('applies every concurrent transfer exactly once', async () => {
    const attempts = 50;

    const results = await Promise.all(
      Array.from({ length: attempts }, (_, index) => transferOne(index)),
    );

    expect(results.every((outcome) => outcome.replayed === false)).toBe(true);

    // 100.00 funded, 50 x 1.00 sent: no lost updates, no double spends.
    expect(await balanceOf(CUSTOMER)).toBe('50.00');
    expect(await balanceOf(MERCHANT)).toBe('50.00');

    // One funding entry plus one per transfer.
    expect(await countRows(dataSource, 'journal_entries')).toBe(attempts + 1);
  });

  it('never lets a balance go negative, however many callers race for it', async () => {
    // 150 attempts against 100.00 of funds: exactly 100 can succeed.
    const attempts = 150;

    const results = await Promise.allSettled(
      Array.from({ length: attempts }, (_, index) => transferOne(index)),
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled');
    const failed = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );

    expect(succeeded).toHaveLength(100);
    expect(failed).toHaveLength(50);
    expect(
      failed.every((r) => r.reason instanceof InsufficientFundsError),
    ).toBe(true);

    expect(await balanceOf(CUSTOMER)).toBe('0.00');
    expect(await balanceOf(MERCHANT)).toBe('100.00');

    // A rejected attempt must leave nothing behind: no entry, no postings.
    expect(await countRows(dataSource, 'journal_entries')).toBe(101);
    expect(await countRows(dataSource, 'postings')).toBe(202);
  });

  it('answers a retried key from the stored result instead of moving money twice', async () => {
    const command = {
      idempotencyKey: 'retry-me',
      actorId: 'test',
      fromAccountId: CUSTOMER,
      toAccountId: MERCHANT,
      amount: { amount: '10.00', currency: 'USD' },
    };

    const first = await handler.execute(command);
    const retry = await handler.execute(command);

    expect(first.replayed).toBe(false);
    expect(retry.replayed).toBe(true);
    expect(retry.result.entryId).toBe(first.result.entryId);

    expect(await balanceOf(CUSTOMER)).toBe('90.00');
    expect(await countRows(dataSource, 'journal_entries')).toBe(2);
  });

  it('keeps the books balanced across every concurrent write', async () => {
    await Promise.allSettled(
      Array.from({ length: 60 }, (_, index) => transferOne(index)),
    );

    // The trial balance: across the whole ledger, per currency, debits and
    // credits must be equal. If any concurrent write had been partially
    // applied, this is where it would show.
    const rows: { currency: string; difference: string }[] =
      await dataSource.query(
        `SELECT currency,
          SUM(
            CASE WHEN direction = 'DEBIT' 
              THEN amount_minor
              ELSE -amount_minor 
            END)::text AS difference
            FROM postings
          GROUP BY currency`,
      );

    expect(rows).not.toHaveLength(0);
    for (const row of rows) expect(row.difference).toBe('0');
  });
});
