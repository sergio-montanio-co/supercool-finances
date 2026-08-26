import { DomainError } from '@/shared/kernel/domain-error';

/**
 * Per-currency totals of an entry that failed to balance. Declared here rather
 * than in the validator: it is the payload of UnbalancedEntryError, and having
 * the error import it from the validator made the two modules circular.
 */
export interface CurrencyImbalance {
  currency: string;
  debits: string;
  credits: string;
  difference: string;
}

export class NonPositiveAmountError extends DomainError {
  readonly code = 'NON_POSITIVE_AMOUNT';
  constructor(amount: string) {
    super(
      `A posting amount must be strictly positive; received ${amount}. ` +
        `The sign of a movement is carried by its direction, never by its amount.`,
      { amount },
    );
  }
}

export class InvalidAccountReferenceError extends DomainError {
  readonly code = 'INVALID_ACCOUNT_REFERENCE';
  constructor(accountId: string) {
    super(`Account id is empty or only whitespace; received ${accountId}`, {
      accountId,
    });
  }
}

export class InvalidDirectionError extends DomainError {
  readonly code = 'INVALID_DIRECTION';
  constructor(direction: string) {
    super(
      `Allowed directions are only DEBIT and CREDIT; received ${direction}`,
      { direction },
    );
  }
}

export class CurrencyNotAcceptedError extends DomainError {
  readonly code = 'CURRENCY_NOT_ACCEPTED_ERROR';
  constructor(
    accountId: string,
    accountCurrency: string,
    receivedCurrency: string,
  ) {
    super(
      `Account ${accountId} operates in ${accountCurrency} and cannot accept ${receivedCurrency}`,
      { accountId, accountCurrency, receivedCurrency },
    );
  }
}

export class AccountClosedError extends DomainError {
  readonly code = 'ACCOUNT_CLOSED_ERROR';
  constructor(accountId: string) {
    super(`Account ${accountId} is closed`, { accountId });
  }
}

export class AccountFrozenError extends DomainError {
  readonly code = 'ACCOUNT_FROZEN_ERROR';
  constructor(accountId: string) {
    super(`Account ${accountId} is frozen and cannot receive postings`, {
      accountId,
    });
  }
}

export class EntryTooSmallError extends DomainError {
  readonly code = 'ENTRY_TOO_SMALL';
  constructor(postingCount: number) {
    super(
      `A journal entry needs at least two postings; received ${postingCount}. ` +
        `Every movement of value has an origin and a destination.`,
      { postingCount },
    );
  }
}

export class UnbalancedEntryError extends DomainError {
  readonly code = 'UNBALANCED_ENTRY';
  constructor(imbalances: CurrencyImbalance[]) {
    const summary = imbalances
      .map((i) => `${i.currency}: debits ${i.debits} vs credits ${i.credits}`)
      .join('; ');
    super(`Journal entry does not balance per currency — ${summary}`, {
      imbalances,
    });
  }
}

export class UnknownAccountError extends DomainError {
  readonly code = 'UNKNOWN_ACCOUNT';
  constructor(missing: string[]) {
    super(`Accounts not found: ${missing.join(', ')}`, { missing });
  }
}

/**
 * A value read back from storage is not one the domain recognises.
 *
 * This is not a user error: it means a row was written by something that did
 * not go through the domain, or a migration changed an allowed set without
 * updating the model. Fail loudly rather than coerce.
 */
export class InvalidStoredValueError extends DomainError {
  readonly code = 'INVALID_STORED_VALUE';
  constructor(field: string, value: string, allowed: readonly string[]) {
    super(
      `Stored value "${value}" is not valid for ${field}; expected one of ${allowed.join(', ')}`,
      { field, value, allowed },
    );
  }
}

export class IncompleteExchangeRateError extends DomainError {
  readonly code = 'INCOMPLETE_EXCHANGE_RATE';
  constructor(entryId: string) {
    super(
      `Journal entry ${entryId} carries a partial exchange rate; rate, source and ` +
        `target currency must be present together or absent together.`,
      { entryId },
    );
  }
}

/**
 * The database refused a write that the domain believed was valid.
 *
 * Unlike every other error here this one is not an expected business outcome:
 * it means an invariant was bypassed somewhere between the entity and the
 * table. It maps to 5xx and should page someone, not be shown to a customer.
 */
export class LedgerIntegrityError extends DomainError {
  readonly code = 'LEDGER_INTEGRITY_VIOLATION';
  constructor(message: string, details: Record<string, unknown> = {}) {
    super(message, details);
  }
}

export class InsufficientFundsError extends DomainError {
  readonly code = 'INSUFFICIENT_FUNDS';
  constructor(accountId: string, available: string, requested: string) {
    super(
      `Account ${accountId} has ${available} available and cannot fund ${requested}`,
      { accountId, available, requested },
    );
  }
}

export class SameAccountTransferError extends DomainError {
  readonly code = 'SAME_ACCOUNT_TRANSFER';
  constructor(accountId: string) {
    super(
      `Source and destination are the same account (${accountId}); a transfer must move value between two accounts`,
      { accountId },
    );
  }
}

export class IdempotencyConflictError extends DomainError {
  readonly code = 'IDEMPOTENCY_CONFLICT';
  constructor(key: string) {
    super(
      `Idempotency key ${key} was already used with a different request payload`,
      { key },
    );
  }
}

export class IdempotentRequestInFlightError extends DomainError {
  readonly code = 'IDEMPOTENT_REQUEST_IN_FLIGHT';
  constructor(key: string) {
    super(
      `A request with idempotency key ${key} is still being processed; retry shortly`,
      { key },
    );
  }
}

export class EntryNotFoundError extends DomainError {
  readonly code = 'ENTRY_NOT_FOUND';
  constructor(entryId: string) {
    super(`Journal entry ${entryId} does not exist`, { entryId });
  }
}

export class EntryAlreadyReversedError extends DomainError {
  readonly code = 'ENTRY_ALREADY_REVERSED';
  constructor(entryId: string) {
    super(
      `Journal entry ${entryId} has already been reversed; a correction cannot itself be corrected twice`,
      { entryId },
    );
  }
}

export class QuoteNotFoundError extends DomainError {
  readonly code = 'QUOTE_NOT_FOUND';
  constructor(quoteId: string) {
    super(`Quote ${quoteId} does not exist`, { quoteId });
  }
}

export class QuoteExpiredError extends DomainError {
  readonly code = 'QUOTE_EXPIRED';
  constructor(quoteId: string, expiredAt: string) {
    super(
      `Quote ${quoteId} expired at ${expiredAt}; request a new one and retry`,
      { quoteId, expiredAt },
    );
  }
}

export class QuoteAlreadyUsedError extends DomainError {
  readonly code = 'QUOTE_ALREADY_USED';
  constructor(quoteId: string, entryId?: string) {
    super(
      `Quote ${quoteId} was already consumed${entryId ? ` by entry ${entryId}` : ''}; a price is honoured once`,
      { quoteId, entryId },
    );
  }
}

export class QuoteCurrencyMismatchError extends DomainError {
  readonly code = 'QUOTE_CURRENCY_MISMATCH';
  constructor(quoteId: string, quoted: string, requested: string) {
    super(
      `Quote ${quoteId} prices ${quoted} and cannot be used for ${requested}`,
      { quoteId, quoted, requested },
    );
  }
}

export class UnsupportedCurrencyPairError extends DomainError {
  readonly code = 'UNSUPPORTED_CURRENCY_PAIR';
  constructor(from: string, to: string) {
    super(`No rate is available for ${from}/${to}`, { from, to });
  }
}

export class SameCurrencyQuoteError extends DomainError {
  readonly code = 'SAME_CURRENCY_QUOTE';
  constructor(currency: string) {
    super(
      `A quote converts between two currencies; ${currency} to itself is not an FX operation`,
      { currency },
    );
  }
}
