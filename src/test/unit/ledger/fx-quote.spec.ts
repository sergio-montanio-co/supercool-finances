import { FxQuote } from '@/modules/ledger/domain/entities/fx-quote';
import {
  QuoteAlreadyUsedError,
  QuoteCurrencyMismatchError,
  QuoteExpiredError,
} from '@/modules/ledger/domain/errors';
import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';

const USD = Currency.fromCode('USD');
const MXN = Currency.fromCode('MXN');
const EUR = Currency.fromCode('EUR');

const QUOTED_AT = new Date('2026-08-25T12:00:00.000Z');
const EXPIRES_AT = new Date('2026-08-25T12:05:00.000Z');

const liveQuote = () =>
  FxQuote.issue({
    id: 'quote-1',
    rate: ExchangeRate.of('17.05', USD, MXN),
    quotedAt: QUOTED_AT,
    expiresAt: EXPIRES_AT,
  });

describe('FxQuote', () => {
  it('is born unconsumed, whatever the caller passes', () => {
    const quote = FxQuote.issue({
      id: 'quote-1',
      rate: ExchangeRate.of('17.05', USD, MXN),
      quotedAt: QUOTED_AT,
      expiresAt: EXPIRES_AT,
      consumedAt: new Date(),
      consumedByEntry: 'entry-1',
    });

    expect(quote.isConsumed).toBe(false);
  });

  it('carries the consumption forward when rehydrated', () => {
    const quote = FxQuote.rehydrate({
      id: 'quote-1',
      rate: ExchangeRate.of('17.05', USD, MXN),
      quotedAt: QUOTED_AT,
      expiresAt: EXPIRES_AT,
      consumedAt: new Date('2026-08-25T12:01:00.000Z'),
      consumedByEntry: 'entry-1',
    });

    expect(quote.isConsumed).toBe(true);
    expect(quote.consumedByEntry).toBe('entry-1');
  });

  it('does not alias the dates it was handed', () => {
    const quotedAt = new Date(QUOTED_AT);
    const quote = FxQuote.issue({
      id: 'quote-1',
      rate: ExchangeRate.of('17.05', USD, MXN),
      quotedAt,
      expiresAt: EXPIRES_AT,
    });

    quotedAt.setFullYear(1999);

    expect(quote.quotedAt.toISOString()).toBe(QUOTED_AT.toISOString());
  });

  describe('expiry', () => {
    it('is live before the expiry instant', () => {
      const quote = liveQuote();
      const instant = new Date('2026-08-25T12:04:59.999Z');

      expect(quote.isExpiredAt(instant)).toBe(false);
      expect(quote.secondsRemainingAt(instant)).toBe(1);
    });

    // The boundary belongs to the dead side.
    it('is expired at the expiry instant itself', () => {
      const quote = liveQuote();

      expect(quote.isExpiredAt(EXPIRES_AT)).toBe(true);
      expect(quote.secondsRemainingAt(EXPIRES_AT)).toBe(0);
    });

    it('never reports negative time remaining', () => {
      expect(
        liveQuote().secondsRemainingAt(new Date('2026-08-25T13:00:00.000Z')),
      ).toBe(0);
    });
  });

  describe('assertUsableAt', () => {
    it('accepts a live quote for the pair it prices', () => {
      expect(() =>
        liveQuote().assertUsableAt(QUOTED_AT, USD, MXN),
      ).not.toThrow();
    });

    it('refuses a quote that has already priced an entry', () => {
      const quote = FxQuote.rehydrate({
        id: 'quote-1',
        rate: ExchangeRate.of('17.05', USD, MXN),
        quotedAt: QUOTED_AT,
        expiresAt: EXPIRES_AT,
        consumedAt: new Date('2026-08-25T12:01:00.000Z'),
        consumedByEntry: 'entry-1',
      });

      expect(() => quote.assertUsableAt(QUOTED_AT, USD, MXN)).toThrow(
        QuoteAlreadyUsedError,
      );
    });

    // "Expired" would hide that someone tried to spend it twice.
    it('reports consumption ahead of expiry when both are true', () => {
      const quote = FxQuote.rehydrate({
        id: 'quote-1',
        rate: ExchangeRate.of('17.05', USD, MXN),
        quotedAt: QUOTED_AT,
        expiresAt: EXPIRES_AT,
        consumedAt: new Date('2026-08-25T12:01:00.000Z'),
        consumedByEntry: 'entry-1',
      });

      expect(() =>
        quote.assertUsableAt(new Date('2026-08-25T13:00:00.000Z'), USD, MXN),
      ).toThrow(QuoteAlreadyUsedError);
    });

    it('refuses an expired quote', () => {
      expect(() => liveQuote().assertUsableAt(EXPIRES_AT, USD, MXN)).toThrow(
        QuoteExpiredError,
      );
    });

    it('refuses a quote priced for another pair', () => {
      expect(() => liveQuote().assertUsableAt(QUOTED_AT, USD, EUR)).toThrow(
        QuoteCurrencyMismatchError,
      );
      expect(() => liveQuote().assertUsableAt(QUOTED_AT, EUR, MXN)).toThrow(
        QuoteCurrencyMismatchError,
      );
    });

    // A spread is not symmetric: 1/17.05 was never promised.
    it('refuses a quote used in the direction it was not priced for', () => {
      expect(() => liveQuote().assertUsableAt(QUOTED_AT, MXN, USD)).toThrow(
        QuoteCurrencyMismatchError,
      );
    });
  });
});
