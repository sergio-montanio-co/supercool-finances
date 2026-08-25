import { Account } from '@/modules/ledger/domain/entities/account';
import { LedgerContext } from '@/modules/ledger/domain/ports/unit-of-work';

/**
 * Integration specs use the same pure builders as the unit suite, plus the one
 * thing that needs a transaction. Re-exported here so a spec has a single
 * import for its fixtures.
 */
export * from '../../fixtures/entries';

export async function seedAccounts(
  context: LedgerContext,
  accounts: Account[],
): Promise<void> {
  for (const item of accounts) {
    await context.accounts.insert(item);
  }
}
