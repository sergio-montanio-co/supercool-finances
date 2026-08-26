import { Injectable } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';

import {
  LedgerContext,
  UnitOfWork,
} from '@/modules/ledger/domain/ports/unit-of-work';
import { LedgerIntegrityError } from '@/modules/ledger/domain/errors';
import { PostgresAccountRepository } from './repositories/account.repository.postgres';
import { PostgresJournalRepository } from './repositories/journal.repository.postgres';
import { PostgresBalanceRepository } from './repositories/balance.repository.postgres';
import { PostgresIdempotencyStore } from './idempotency.store';
import { PostgresOutboxRepository } from './repositories/outbox.repository.postgres';
import { PostgresQuoteRepository } from './repositories/quote.repository.postgres';
import { PostgresReconciliationRepository } from './repositories/reconciliation.repository.postgres';

/** Postgres SQLSTATE for check_violation. */
const CHECK_VIOLATION = '23514';

@Injectable()
export class PostgresUnitOfWork implements UnitOfWork {
  constructor(private readonly dataSource: DataSource) {}

  async withTransaction<T>(
    work: (context: LedgerContext) => Promise<T>,
  ): Promise<T> {
    const runner: QueryRunner = this.dataSource.createQueryRunner();

    await runner.connect();
    // READ COMMITTED on purpose: correctness comes from the explicit row locks
    // taken in deterministic order, not from the isolation level. SERIALIZABLE
    // would add serialization-failure retries without adding a guarantee we
    // rely on. Stated explicitly so the choice is visible, not inherited.
    await runner.startTransaction('READ COMMITTED');

    try {
      const context: LedgerContext = {
        accounts: new PostgresAccountRepository(runner),
        journal: new PostgresJournalRepository(runner),
        balances: new PostgresBalanceRepository(runner),
        idempotency: new PostgresIdempotencyStore(runner),
        outbox: new PostgresOutboxRepository(runner),
        quotes: new PostgresQuoteRepository(runner),
        reconciliation: new PostgresReconciliationRepository(runner),
      };

      const result = await work(context);
      await this.commit(runner);
      return result;
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      // Always. A connection that never returns to the pool is a leak that
      // takes the service down under load, long after the request that caused it.
      await runner.release();
    }
  }

  /**
   * The balance trigger is DEFERRABLE INITIALLY DEFERRED, so it fires here at
   * COMMIT rather than on INSERT. It is the only deferred constraint in the
   * schema, which is why a check violation surfacing at commit can be
   * attributed to it.
   *
   * Reaching this branch is not an expected business outcome: the domain
   * refuses to build an unbalanced entry, so if the database still rejects one
   * something wrote around the model. It is escalated as an integrity failure,
   * not returned to the caller as a validation error.
   */
  private async commit(runner: QueryRunner): Promise<void> {
    try {
      await runner.commitTransaction();
    } catch (error) {
      const driverError = error as { code?: string; message?: string };

      if (driverError?.code === CHECK_VIOLATION) {
        throw new LedgerIntegrityError(
          'The database rejected an unbalanced journal entry at commit. The domain ' +
            'invariant was bypassed somewhere between the entity and the table; ' +
            'investigate before accepting further writes.',
          { sqlState: driverError.code, detail: driverError.message },
        );
      }

      throw error;
    }
  }
}
