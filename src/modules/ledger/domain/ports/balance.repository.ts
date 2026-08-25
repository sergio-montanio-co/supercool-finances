import { Money } from '@/shared/kernel/money';

export interface BalanceRepository {
  /**
   * Lock balance entries for the given account ids and return the current balance for each account
   * The lock should be deterministic, which makes impossible interlocking between two concurrent transactions.
   */
  lockAndRead(accountIds: string[]): Promise<Map<string, Money>>;
  read(accountId: string): Promise<Money>;
  applyDeltas(deltas: Map<string, Money>): Promise<void>;
  // Base for reconciliations
  recomputeFromPostings(accountId: string): Promise<Money>;
}
