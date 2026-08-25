import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';
import { Posting } from '../entities/posting';
import { Direction } from '../value-objects/direction';
import { EntryTooSmallError, UnbalancedEntryError } from '../errors';

export interface CurrencyImbalance {
    currency: string;
    debits: string;
    credits: string;
    difference: string;
}

function totalsByCurrency(
    postings: readonly Posting[]
): Map<string, { currency: Currency, debits: bigint, credits: bigint }> {
    const totals = new Map<
        string,
        { currency: Currency, debits: bigint, credits: bigint }
    >

    for (const posting of postings) {
        const code = posting.currency.code;
        const bucket = totals.get(code) ?? {
            currency: posting.currency,
            debits: 0n,
            credits: 0n
        }

        if (posting.direction === Direction.DEBIT) {
            bucket.debits += posting.amount.minorUnits
        } else {
            bucket.credits += posting.amount.minorUnits
        }

        totals.set(code, bucket)
    }

    return totals
}

export function assertBalancedPerCurrency(postings: readonly Posting[]): void {
    if (postings.length < 2) {
        throw new EntryTooSmallError(postings.length)
    }

    const totals = totalsByCurrency(postings);
    const imbalances: CurrencyImbalance[] = [];

    for (const [code, bucket] of totals) {
        if (bucket.debits === bucket.credits) continue;

        imbalances.push({
            currency: code,
            debits: Money.fromMinorUnits(bucket.debits, bucket.currency).toDecimalString(),
            credits: Money.fromMinorUnits(bucket.credits, bucket.currency).toDecimalString(),
            difference: Money.fromMinorUnits(
                bucket.debits - bucket.credits,
                bucket.currency
            ).toDecimalString()
        })
    }

    if (imbalances.length > 0) {
        throw new UnbalancedEntryError(imbalances)
    }
}

export function currenciesIn(postings: readonly Posting[]): Currency[] {
    return [...totalsByCurrency(postings).values()].map((bucket) => bucket.currency);
}

export function totalIn(
    postings: readonly Posting[],
    currency: Currency,
    direction: Direction
): Money {
    const bucket = totalsByCurrency(postings).get(currency.code);
    if (!bucket) return Money.zero(currency);

    return Money.fromMinorUnits(
        direction === Direction.DEBIT ? bucket.debits : bucket.credits,
        currency
    )
}