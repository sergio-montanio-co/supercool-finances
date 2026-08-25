import { DomainError } from '@/shared/kernel/domain-error';
import { Direction } from '../value-objects/direction';
import { CurrencyImbalance } from '../services/double-entry.validator';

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
        super(
            `Accound id is empty or only has spaces; received ${accountId}`, { accountId }
        );
    }
}

export class InvalidDirectionError extends DomainError {
    readonly code = 'INVALID_DIRECTION'
    constructor(direction: string) {
        super(
            `Allowed directions are only ${Direction.CREDIT} and ${Direction.DEBIT}` +
            `Received ${direction}`,
            { direction }
        )
    }
}

export class CurrencyNotAcceptedError extends DomainError {
    readonly code = 'CURRENCY_NOT_ACCEPTED_ERROR';
    constructor(accountId: string, accountCurrency: string, receivedCurrency: string) {
        super(
            `Account ${accountId} operates in ${accountCurrency} and cannot accept ${receivedCurrency}`,
            { accountId, accountCurrency, receivedCurrency }
        )
    }
}

export class AccountClosedError extends DomainError {
    readonly code = 'ACCOUNT_CLOSED_ERROR';
    constructor(accountId: string) {
        super(
            `Account ${accountId} is closed`,
            { accountId }
        )
    }
}

export class AccountFrozenError extends DomainError {
    readonly code = 'ACCOUNT_FROZEN_ERROR'
    constructor(accountId: string) {
        super(`Account ${accountId} is frozen and cannot receive postings`, { accountId });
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
            .join('; ')
        super(`Journal entry does not balance per currency — ${summary}`, { imbalances });
    }
}