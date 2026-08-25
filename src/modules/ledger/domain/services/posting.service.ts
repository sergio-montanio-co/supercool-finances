import { Money } from '@/shared/kernel/money';
import { Account } from '../entities/account';
import { JournalEntry } from '../entities/journal-entry';
import { InsufficientFundsError, UnknownAccountError } from '../errors';

export interface PostingPlan {
  deltas: Map<string, Money>;
  resultingBalances: Map<string, Money>;
}

export function computeDeltas(
  entry: JournalEntry,
  accounts: Map<string, Account>,
): Map<string, Money> {
  const deltas = new Map<string, Money>();

  for (const posting of entry.postings) {
    const account = accounts.get(posting.accountId);
    if (!account) throw new UnknownAccountError([posting.accountId]);

    // Frozen or closed accounts reject movement regardless of the amount.
    account.assertCanPost();

    // signedDelta also asserts the posting is in the account's currency, so a
    // mismatched leg fails here rather than corrupting a balance.
    const movement = account.signedDelta(posting.direction, posting.amount);
    const accumulated = deltas.get(posting.accountId);

    deltas.set(
      posting.accountId,
      accumulated ? accumulated.plus(movement) : movement,
    );
  }

  return deltas;
}

export function planEntry(
  entry: JournalEntry,
  accounts: Map<string, Account>,
  balances: Map<string, Money>,
): PostingPlan {
  const missing = entry
    .involvedAccountIds()
    .filter((id) => !accounts.has(id) || !balances.has(id));
  if (missing.length > 0) throw new UnknownAccountError(missing);

  const deltas = computeDeltas(entry, accounts);

  const resultingBalances = new Map<string, Money>();

  for (const [accountId, delta] of deltas) {
    const account = accounts.get(accountId)!;
    const resulting = balances.get(accountId)!.plus(delta);

    if (!account.permitsBalance(resulting)) {
      throw new InsufficientFundsError(
        accountId,
        balances.get(accountId)!.toDecimalString(),
        delta.negated().toDecimalString(),
      );
    }

    resultingBalances.set(accountId, resulting);
  }

  return { deltas, resultingBalances };
}
