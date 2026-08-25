import { Currency } from './currency';
import { DomainError } from './domain-error';
import {
    divideWithHalfEven,
    formatScaledDecimal,
    parseScaledDecimal,
    powerOfTen
} from './decimal';
import { ExchangeRate } from './exchange-rate';


export class CurrencyMismatchError extends DomainError {
    readonly code = 'CURRENCY_MISMATCH';
    constructor(readonly left: string, readonly right: string) {
        super(`Cannot operate on different currencies: ${left} and ${right}`);
    }
}

export class RateNotApplicableError extends DomainError {
    readonly code = 'RATE_NOT_APPLICABLE';
    constructor(amountCurrency: string, rateFrom: string) {
        super(
            `Cannot apply a rate from ${rateFrom} to an amount in ${amountCurrency}`,
            { amountCurrency, rateFrom },
        );
    }
}

export class Money {
    private constructor(
        readonly minorUnits: bigint,
        readonly currency: Currency
    ) {
        Object.freeze(this);
    }

    static fromMinorUnits(minorUnits: bigint, currency: Currency): Money {
        return new Money(minorUnits, currency);
    }

    static zero(currency: Currency): Money {
        return new Money(0n, currency);
    }

    /**
     * Accepts string not number cause pression can be lost while JSON.parsing
     */
    static fromDecimalString(value: string, currency: Currency): Money {
        return new Money(parseScaledDecimal(value, currency.decimalPlaces), currency);
    }

    private assertSameCurrency(other: Money): void {
        if (!this.currency.equals(other.currency)) {
            throw new CurrencyMismatchError(this.currency.code, other.currency.code);
        }
    }

    plus(other: Money): Money {
        this.assertSameCurrency(other);
        return new Money(this.minorUnits + other.minorUnits, this.currency);
    }
    minus(other: Money): Money {
        this.assertSameCurrency(other);
        return new Money(this.minorUnits - other.minorUnits, this.currency);
    }
    negated(): Money {
        return new Money(-this.minorUnits, this.currency);
    }

    convertTo(rate: ExchangeRate): Money {
        if (!rate.appliesTo(this.currency)) {
            throw new RateNotApplicableError(this.currency.code, rate.from.code);
        }

        const numerator = this.minorUnits * rate.scaledRate * powerOfTen(rate.to.decimalPlaces);
        const denominator = powerOfTen(this.currency.decimalPlaces + ExchangeRate.SCALE);
        return Money.fromMinorUnits(divideWithHalfEven(numerator, denominator), rate.to);
    }

    compareTo(other: Money): number {
        this.assertSameCurrency(other);
        if (this.minorUnits < other.minorUnits) return -1;
        if (this.minorUnits > other.minorUnits) return 1;
        return 0;
    }
    equals(other: Money): boolean {
        return (
            this.currency.equals(other.currency) && this.minorUnits === other.minorUnits
        )
    }
    isZero(): boolean {
        return this.minorUnits === 0n;
    }
    isPositive(): boolean {
        return this.minorUnits > 0n;
    }
    isNegative(): boolean {
        return this.minorUnits < 0n;
    }
    isGreaterThan(other: Money): boolean {
        return this.compareTo(other) > 0;
    }
    isLessThan(other: Money): boolean {
        return this.compareTo(other) < 0;
    }

    toDecimalString(): string {
        return formatScaledDecimal(this.minorUnits, this.currency.decimalPlaces);
    }
    toString(): string {
        return `${this.toDecimalString()} ${this.currency.code}`;
    }
    toJSON(): { amount: string; currency: string } {
        return {
            amount: this.toDecimalString(),
            currency: this.currency.code,
        };
    }
}