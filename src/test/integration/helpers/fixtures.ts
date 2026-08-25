import { randomUUID } from 'node:crypto';

import { Currency } from '@/shared/kernel/currency';
import { Money } from '@/shared/kernel/money';
import { Account, AccountType } from '@/modules/ledger/domain/entities/account';
import {
  EntryType,
  JournalEntry,
} from '@/modules/ledger/domain/entities/journal-entry';
import { Posting } from '@/modules/ledger/domain/entities/posting';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { LedgerContext } from '@/modules/ledger/domain/ports/unit-of-work';

export const USD = Currency.fromCode('USD');
export const MXN = Currency.fromCode('MXN');

/** journal_entries.id is a UUID column, so entry ids cannot be slugs here. */
export const entryId = (): string => randomUUID();

export function account(
  id: string,
  currency: Currency,
  type: AccountType = AccountType.ASSET,
  allowsNegativeBalance = true,
): Account {
  return Account.open({
    id,
    ownerId: id.startsWith('system:') ? null : 'owner-1',
    type,
    currency,
    allowsNegativeBalance,
  });
}

export async function seedAccounts(
  context: LedgerContext,
  accounts: Account[],
): Promise<void> {
  for (const item of accounts) {
    await context.accounts.insert(item);
  }
}

export interface TransferProps {
  id?: string;
  debitAccountId: string;
  creditAccountId: string;
  amount: Money;
  idempotencyKey?: string;
}

/** The smallest thing the ledger accepts: one debit, one matching credit. */
export function balancedTransfer(props: TransferProps): JournalEntry {
  return JournalEntry.create({
    id: props.id ?? entryId(),
    postings: [
      Posting.debit(props.debitAccountId, props.amount),
      Posting.credit(props.creditAccountId, props.amount),
    ],
    occurredAt: new Date('2026-01-15T10:00:00.000Z'),
    metadata: {
      type: EntryType.TRANSFER,
      actorId: 'actor-1',
      idempotencyKey: props.idempotencyKey,
    },
  });
}

export interface FxTransferProps {
  id?: string;
  fromAccountId: string;
  fromClearingId: string;
  toClearingId: string;
  toAccountId: string;
  fromAmount: Money;
  toAmount: Money;
}

/**
 * A cross-currency movement: four postings, balanced independently in each
 * currency, bridged by a pair of clearing accounts.
 */
export function fxTransfer(props: FxTransferProps): JournalEntry {
  return JournalEntry.create({
    id: props.id ?? entryId(),
    postings: [
      Posting.debit(props.fromAccountId, props.fromAmount),
      Posting.credit(props.fromClearingId, props.fromAmount),
      Posting.debit(props.toClearingId, props.toAmount),
      Posting.credit(props.toAccountId, props.toAmount),
    ],
    occurredAt: new Date('2026-01-15T11:00:00.000Z'),
    metadata: {
      type: EntryType.FX_TRANSFER,
      actorId: 'actor-1',
      exchangeRate: ExchangeRate.fromScaled(
        17_000_000n,
        props.fromAmount.currency,
        props.toAmount.currency,
      ),
    },
  });
}

/**
 * Signed balance movement per account, the way a posting service would compute
 * it: direction resolved against each account's normal balance.
 */
export function deltasFor(
  entry: JournalEntry,
  accounts: Map<string, Account>,
): Map<string, Money> {
  const deltas = new Map<string, Money>();

  for (const posting of entry.postings) {
    const target = accounts.get(posting.accountId);
    if (!target) {
      throw new Error(`Fixture is missing account ${posting.accountId}`);
    }

    const delta = target.signedDelta(posting.direction, posting.amount);
    const current = deltas.get(posting.accountId);
    deltas.set(posting.accountId, current ? current.plus(delta) : delta);
  }

  return deltas;
}
