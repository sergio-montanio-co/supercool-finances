import { DataSource } from 'typeorm';

import { PostgresIdempotencyStore } from '@/modules/ledger/infrastructure/persistence/idempotency.store';

import { PostgresUnitOfWork } from '@/modules/ledger/infrastructure/persistence/unit-of-work.postgres';
import { Money } from '@/shared/kernel/money';

import {
  countRows,
  createTestDataSource,
  inTransaction,
  truncateAll,
} from '../helpers/database';
import {
  USD,
  account,
  balancedTransfer,
  seedAccounts,
} from '../helpers/fixtures';

const KEY = 'idem-key-transfer-1';
const REQUEST_HASH = 'sha256:aaaa';
const OTHER_REQUEST_HASH = 'sha256:bbbb';
const MISSING_ENTRY_ID = 'a2f0e9f6-0000-4000-8000-000000000001';
const DEBIT_ACCOUNT = 'customer:sergio:USD';
const CREDIT_ACCOUNT = 'system:settlement:USD';

/**
 * Idempotency is what stands between a network retry and money moving twice,
 * so these specs exercise the real claim/complete cycle rather than asserting
 * on rows written by hand: a store that never completes a claim would pass the
 * latter and fail every customer.
 */
describe('Persistence — Idempotency', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await truncateAll(dataSource);
  });

  it('replays the stored response for a repeated key with the same payload', async () => {
    const response = { status: 'posted', amount: '100.00', currency: 'USD' };

    // First attempt: claim the key, do the work, record the outcome — all in
    // one transaction, the way a use case will.
    const first = await inTransaction(dataSource, async (runner) => {
      const store = new PostgresIdempotencyStore(runner);
      const outcome = await store.claim(KEY, REQUEST_HASH);
      // No entry id here on purpose: this spec covers the claim/complete
      // protocol in isolation. Linking a real entry is asserted below.
      await store.complete(KEY, response);
      return outcome;
    });
    expect(first).toEqual({ kind: 'PROCEED' });

    // The retry never reaches the work: it is answered from the stored result.
    const second = await inTransaction(dataSource, (runner) =>
      new PostgresIdempotencyStore(runner).claim(KEY, REQUEST_HASH),
    );

    expect(second).toEqual({ kind: 'REPLAY', response });
  });

  it('reports a conflict for the same key with a different payload', async () => {
    const first = await inTransaction(dataSource, async (runner) => {
      const store = new PostgresIdempotencyStore(runner);
      const outcome = await store.claim(KEY, REQUEST_HASH);
      await store.complete(KEY, { status: 'posted' });
      return outcome;
    });
    expect(first).toEqual({ kind: 'PROCEED' });

    const second = await inTransaction(dataSource, (runner) =>
      new PostgresIdempotencyStore(runner).claim(KEY, OTHER_REQUEST_HASH),
    );

    expect(second).toEqual({ kind: 'CONFLICT' });

    // The original record is untouched: a mismatched retry must not overwrite
    // the outcome of the request that actually ran.
    const rows: { request_hash: string }[] = await dataSource.query(
      `SELECT request_hash FROM idempotency_records WHERE key = $1`,
      [KEY],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].request_hash).toBe(REQUEST_HASH);
  });

  it('forgets a claim whose transaction rolled back, so the retry executes for real', async () => {
    // A failed attempt must leave no trace. The claim shares the transaction
    // with the postings, so if the entry never happened the key is free again.
    await expect(
      inTransaction(dataSource, async (runner) => {
        await new PostgresIdempotencyStore(runner).claim(KEY, REQUEST_HASH);
        throw new Error('the work failed after claiming the key');
      }),
    ).rejects.toThrow('the work failed after claiming the key');

    expect(await countRows(dataSource, 'idempotency_records')).toBe(0);

    const retry = await inTransaction(dataSource, (runner) =>
      new PostgresIdempotencyStore(runner).claim(KEY, REQUEST_HASH),
    );

    expect(retry).toEqual({ kind: 'PROCEED' });
  });

  it('reports a claim that committed without completing as still in flight', async () => {
    // Simulates a process that died between claiming and completing: the
    // record is durable but unfinished, so a retry must not be told the work
    // succeeded, nor be allowed to run it a second time.
    await inTransaction(dataSource, (runner) =>
      new PostgresIdempotencyStore(runner).claim(KEY, REQUEST_HASH),
    );

    const retry = await inTransaction(dataSource, (runner) =>
      new PostgresIdempotencyStore(runner).claim(KEY, REQUEST_HASH),
    );

    expect(retry).toEqual({ kind: 'IN_FLIGHT' });
  });

  it('refuses to record a completion against an entry that does not exist', async () => {
    // entry_id is a foreign key, so a completed record cannot claim an entry
    // the ledger never wrote. The database is what makes that guarantee, not
    // the store.
    await expect(
      inTransaction(dataSource, async (runner) => {
        const store = new PostgresIdempotencyStore(runner);
        await store.claim(KEY, REQUEST_HASH);
        await store.complete(KEY, { status: 'posted' }, MISSING_ENTRY_ID);
      }),
    ).rejects.toThrow(/foreign key/i);
  });

  it('links a completed record to the entry it produced', async () => {
    const unitOfWork = new PostgresUnitOfWork(dataSource);

    await unitOfWork.withTransaction((context) =>
      seedAccounts(context, [
        account(DEBIT_ACCOUNT, USD),
        account(CREDIT_ACCOUNT, USD),
      ]),
    );

    const entry = balancedTransfer({
      debitAccountId: DEBIT_ACCOUNT,
      creditAccountId: CREDIT_ACCOUNT,
      amount: Money.fromDecimalString('100.00', USD),
      idempotencyKey: KEY,
    });

    await unitOfWork.withTransaction(async (context) => {
      const claim = await context.idempotency.claim(KEY, REQUEST_HASH);
      expect(claim).toEqual({ kind: 'PROCEED' });

      await context.journal.append(entry);
      await context.idempotency.complete(KEY, { entryId: entry.id }, entry.id);
    });

    const rows: { entry_id: string; status: string }[] = await dataSource.query(
      `SELECT entry_id, status FROM idempotency_records WHERE key = $1`,
      [KEY],
    );
    expect(rows[0]).toEqual({ entry_id: entry.id, status: 'COMPLETED' });
  });
});
