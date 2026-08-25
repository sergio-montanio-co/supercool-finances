import { AccountRepository } from './account.repository';
import { JournalRepository } from './journal.repository';
import { BalanceRepository } from './balance.repository';
import { IdempotencyStore } from './idempotency.store';
import { OutboxRepository } from './outbox.repository';

export interface LedgerContext {
  accounts: AccountRepository;
  journal: JournalRepository;
  balances: BalanceRepository;
  idempotency: IdempotencyStore;
  outbox: OutboxRepository;
}

export interface UnitOfWork {
  withTransaction<T>(work: (context: LedgerContext) => Promise<T>): Promise<T>;
}
