import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate, InvalidExchangeRateError } from '@/shared/kernel/exchange-rate';
import { Money, RateNotApplicableError } from '@/shared/kernel/money';

const USD = Currency.fromCode('USD');
const MXN = Currency.fromCode('MXN');
const JPY = Currency.fromCode('JPY');

describe('ExchangeRate', () => {
    describe('Valid construction', () => {
        it('Accepts a valid 8 decimal places rate', () => {
            const rate = ExchangeRate.of('1.70345000', USD, MXN);
            expect(rate.toDecimalString()).toBe('1.70345000');
        });
        it('Accepts a valied integer rate "17" -> "17.00000000"', () => {
            const rate = ExchangeRate.of('17', USD, MXN);
            expect(rate.toDecimalString()).toBe('17.00000000');
        });
        it('Keeps precision declared at formatting', () => {
            const rate = ExchangeRate.of('1.70345', USD, MXN);
            expect(rate.toDecimalString()).toBe('1.70345000');
        });
    });

    describe('Rejects impossible rates', () => {
        it.each([
            '0',
            '-1',
            '1.703450001',
            '1.70345a'
        ])('Throws InvalidExchangeRateError for "%s"', (value) => {
            expect(() => ExchangeRate.of(value, USD, MXN)).toThrow(InvalidExchangeRateError);
        });
        it('The error exposes a stable "code"', () => {
            try {
                ExchangeRate.of('0', USD, MXN);
            } catch (error: any) {
                expect(error).toBeInstanceOf(InvalidExchangeRateError);
                expect(error.code).toBe('INVALID_EXCHANGE_RATE');
            }
        })
    });

    describe('The direction is part of the identity', () => {
        it('USD -> MXN is not equal to MXN -> USD', () => {
            const usdToMxn = ExchangeRate.of('1.70345000', USD, MXN);
            const mxnToUsd = ExchangeRate.of('0.58700000', MXN, USD);

            expect(usdToMxn.equals(mxnToUsd)).toBe(false);
        });
        it('appliesTo() returns true for the "from" currency and false for the "to" currency', () => {
            const usdToMxn = ExchangeRate.of('1.70345000', USD, MXN);

            expect(usdToMxn.appliesTo(USD)).toBe(true);
            expect(usdToMxn.appliesTo(MXN)).toBe(false);
        });
    });

    describe('convertTo()', () => {
        it('Converts USD to MXN given a exchange rate', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const rate = ExchangeRate.fromScaled(2_000_000_000n, USD, MXN);
            const result = usd.convertTo(rate);

            expect(result.toDecimalString()).toBe('2000.00');
            expect(result.currency.code).toBe('MXN');
        });
        it('Adjusts for different decimal places between currencies', () => {
            const usd = Money.fromDecimalString('100.00', USD);
            const rate = ExchangeRate.fromScaled(15_025_000_000n, USD, JPY);
            const result = usd.convertTo(rate);

            expect(result.toDecimalString()).toBe('15025');
            expect(result.currency.code).toBe('JPY');
        });
        it('Rounds using half-even rounding', () => {
            const a = Money.fromMinorUnits(5n, USD);
            const aRate = ExchangeRate.fromScaled(50_000_000n, USD, USD);
            expect(a.convertTo(aRate).minorUnits).toBe(2n);

            const b = Money.fromMinorUnits(15n, USD);
            const bRate = ExchangeRate.fromScaled(50_000_000n, USD, USD);
            expect(b.convertTo(bRate).minorUnits).toBe(8n);
        });
        it('Throws RateNotApplicableError when the rate does not apply to the money currency', () => {
            const jpy = Money.fromDecimalString('15015', JPY);
            const rate = ExchangeRate.fromScaled(1_703_450_000n, USD, MXN);

            expect(() => jpy.convertTo(rate)).toThrow(RateNotApplicableError);
        });
    });
});