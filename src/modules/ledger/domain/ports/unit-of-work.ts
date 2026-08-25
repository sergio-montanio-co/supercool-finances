import { AccountRepository } from './account.repository';
import { JournalRepository } from './journal.repository';
import { BalanceRepository } from './balance.repository';
import { IdempotencyStore } from './idempotency.store';

/**
 * The collaborators available inside a transaction.
 *
 * They exist nowhere else: a use case cannot obtain a repository outside
 * `withTransaction`, so the entry, the balances and the idempotency record
 * share one transaction by construction rather than by discipline.
 */
export interface LedgerContext {
  accounts: AccountRepository;
  journal: JournalRepository;
  balances: BalanceRepository;
  idempotency: IdempotencyStore;
}

export interface UnitOfWork {
  withTransaction<T>(work: (context: LedgerContext) => Promise<T>): Promise<T>;
}
