import { Currency } from '@/shared/kernel/currency';
import {
    InvalidDecimalError,
} from '@/shared/kernel/decimal';
import {
    ExchangeRate,
} from '@/shared/kernel/exchange-rate';
import {
    Money,
    CurrencyMismatchError,
} from '@/shared/kernel/money';

const USD = Currency.fromCode('USD');
const MXN = Currency.fromCode('MXN');
const JPY = Currency.fromCode('JPY');

describe('Money', () => {
    describe('Problem to solve', () => {
        it('Does not allow floating point arithmetic', () => {
            const a = Money.fromDecimalString('0.10', USD);
            const b = Money.fromDecimalString('0.20', USD);

            expect(a.plus(b).toDecimalString()).toBe('0.30');
        });
        it('Keeps precision in big amounts', () => {
            const huge = Money.fromDecimalString('9007199254740993.99', USD);
            expect(huge.toDecimalString()).toBe('9007199254740993.99');
        });
        it('Keep minorUnits immutable', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            usd.plus(Money.fromDecimalString('50.00', USD));
            expect(usd.toDecimalString()).toBe('100.00');
        });
    });

    describe('Keeps exponent of each currency', () => {
        it('Accepts 2 decimal places for USD', () => {
            expect(Money.fromDecimalString('100.45', USD).minorUnits).toBe(10045n);
        });
        it('Rejects decimals in JPY', () => {
            expect(() => Money.fromDecimalString('100.45', JPY)).toThrow(
                InvalidDecimalError
            );
        });
        it('Formats JPY without decimals', () => {
            expect(Money.fromMinorUnits(15025n, JPY).toDecimalString()).toBe('15025');
        });
    });

    describe('Blocks mixing currencies', () => {
        it('Throws when adding different currencies', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const mxn = Money.fromDecimalString('100.00', MXN);

            expect(() => usd.plus(mxn)).toThrow(CurrencyMismatchError);
        });
        it('Report both currencies in the error', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const mxn = Money.fromDecimalString('100.00', MXN);

            expect(() => usd.plus(mxn)).toThrow(/USD.*MXN/);
        });
        it('Compares between different currencies', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const mxn = Money.fromDecimalString('100.00', MXN);

            expect(() => usd.compareTo(mxn)).toThrow(CurrencyMismatchError);
        });
        it('Equals between different currencies', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const mxn = Money.fromDecimalString('100.00', MXN);

            expect(usd.equals(mxn)).toBe(false);
        });
    });

    describe('Converts between currencies', () => {
        it('Converts USD to MXN', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const rate = ExchangeRate.fromScaled(1_703_450_000n, USD, MXN);
            const result = usd.convertTo(rate);

            expect(result.toDecimalString()).toBe('1703.45');
            expect(result.currency.code).toBe('MXN');
        });
        it('Properly adjusts between currencies with different decimal places', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const rate = ExchangeRate.fromScaled(15_025_000_000n, USD, JPY);
            const result = usd.convertTo(rate);

            expect(result.toDecimalString()).toBe('15025');
        });
        it('Rounds using half-even rounding', () => {
            const a = Money.fromMinorUnits(5n, USD);
            const aRate = ExchangeRate.fromScaled(50_000_000n, USD, USD);
            expect(a.convertTo(aRate).minorUnits).toBe(2n);

            const b = Money.fromMinorUnits(15n, USD);
            const bRate = ExchangeRate.fromScaled(50_000_000n, USD, USD);
            expect(b.convertTo(bRate).minorUnits).toBe(8n);
        });
    });

    describe('Arithmetic operations', () => {
        it('Negative substraction is allowd', () => {
            const a = Money.fromDecimalString('100.00', USD);
            const b = Money.fromDecimalString('150.00', USD);

            const result = a.minus(b);
            expect(result.minorUnits).toBe(-5000n);
        });
    });

    describe('Converts from decimal strings', () => {
        it('Negative values are accepted', () => {
            const usd = Money.fromDecimalString('-50.00', USD);
            expect(usd.minorUnits).toBe(-5000n);
        });
        it.each([
            ['abc'],
            [''],
            ['1.2.3'],
            ['1,000.00'],
        ])('Rejects invalid format: "%s"', (value) => {
            expect(() => Money.fromDecimalString(value, USD)).toThrow(
                InvalidDecimalError
            );
        });
        it('Fill missing decimals with zeros', () => {
            const usd = Money.fromDecimalString('100.5', USD);
            expect(usd.minorUnits).toBe(10050n);
        });
    });

    describe('JSON serialization', () => {
        it('Serializes to JSON', () => {
            const usd = Money.fromDecimalString('100.50', USD);
            const json = usd.toJSON();

            expect(json.amount).toBe('100.50');
            expect(json.currency).toBe('USD');
        });
    });
});