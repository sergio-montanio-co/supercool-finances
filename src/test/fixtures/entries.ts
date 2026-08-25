import { randomUUID } from 'node:crypto';

import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { Money } from '@/shared/kernel/money';
import { Account, AccountType } from '@/modules/ledger/domain/entities/account';
import {
  EntryType,
  JournalEntry,
} from '@/modules/ledger/domain/entities/journal-entry';
import { Posting } from '@/modules/ledger/domain/entities/posting';
import { computeDeltas } from '@/modules/ledger/domain/services/posting.service';

export const USD = Currency.fromCode('USD');
export const MXN = Currency.fromCode('MXN');

/** journal_entries.id is a UUID column, so entry ids cannot be slugs. */
export const entryId = (): string => randomUUID();

export const usd = (amount: string): Money =>
  Money.fromDecimalString(amount, USD);
export const mxn = (amount: string): Money =>
  Money.fromDecimalString(amount, MXN);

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
        1_700_000_000n,
        props.fromAmount.currency,
        props.toAmount.currency,
      ),
    },
  });
}

/** The canonical FX entry from the README: 100 USD out, 1,700 MXN in. */
export function createUsdToMxnFxEntry(): JournalEntry {
  return fxTransfer({
    id: 'a2f0e9f6-0000-4000-8000-0000000000fx'.replace('fx', '01'),
    fromAccountId: 'customer:sergio:USD',
    fromClearingId: 'system:fx_clearing:USD',
    toClearingId: 'system:fx_clearing:MXN',
    toAccountId: 'customer:sergio:MXN',
    fromAmount: usd('100.00'),
    toAmount: mxn('1700.00'),
  });
}

/**
 * Signed balance movement per account.
 *
 * Delegates to the domain service rather than restating the rule: a fixture
 * that reimplements how direction maps to sign would agree with a bug in it.
 */
export function deltasFor(
  entry: JournalEntry,
  accounts: Map<string, Account>,
): Map<string, Money> {
  return computeDeltas(entry, accounts);
}
