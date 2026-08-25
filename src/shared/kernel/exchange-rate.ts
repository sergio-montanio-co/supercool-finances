import { Currency } from './currency';
import { DomainError } from './domain-error';
import { formatScaledDecimal, InvalidDecimalError, parseScaledDecimal } from './decimal';

export class InvalidExchangeRateError extends DomainError {
    readonly code = 'INVALID_EXCHANGE_RATE';
    constructor(value: string, reason: string) {
        super(`Invalid exchange rate "${value}": ${reason}`, { value, reason });
    }
}

export class ExchangeRate {
    static readonly SCALE = 8;

    private constructor(
        readonly scaledRate: bigint,
        readonly from: Currency,
        readonly to: Currency
    ) {
        Object.freeze(this);
    }

    static of(value: string, from: Currency, to: Currency): ExchangeRate {
        try {
            const scaledRate = parseScaledDecimal(value, ExchangeRate.SCALE);

            if (scaledRate <= 0n) {
                throw new InvalidExchangeRateError(
                    value,
                    'must be a positive number'
                );
            }

            return new ExchangeRate(scaledRate, from, to);
        } catch (error) {
            if (error instanceof InvalidDecimalError) {
                throw new InvalidExchangeRateError(value, error.reason);
            }

            throw new InvalidExchangeRateError(
                value,
                'invalid number'
            )
        }
    }
    static fromScaled(
        scaledValue: bigint,
        from: Currency,
        to: Currency
    ) {
        if (scaledValue <= 0n) {
            throw new InvalidExchangeRateError(
                scaledValue.toString(),
                'must be a positive number',
            );
        }

        return new ExchangeRate(scaledValue, from, to);
    }
    toDecimalString(): string {
        return formatScaledDecimal(this.scaledRate, ExchangeRate.SCALE);
    }
    equals(other: ExchangeRate): boolean {
        return (
            this.scaledRate === other.scaledRate &&
            this.from.equals(other.from) &&
            this.to.equals(other.to)
        )
    }
    appliesTo(currency: Currency): boolean {
        return this.from.equals(currency);
    }
    toString(): string {
        return `${this.from.code}/${this.to.code} @ ${this.toDecimalString()}`;
    }
    toJSON(): { rate: string; from: string; to: string } {
        return {
            rate: this.toDecimalString(),
            from: this.from.code,
            to: this.to.code,
        };
    }
}