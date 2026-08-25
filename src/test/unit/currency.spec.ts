import {
  Currency,
  UnsupportedCurrencyError,
} from '@/shared/kernel/currency';

describe('Currency', () => {
  it('normalises the code it is given', () => {
    expect(Currency.fromCode(' usd ').code).toBe('USD');
  });

  it('returns the same instance for the same code', () => {
    // A single instance per currency means equality never depends on how the
    // value was constructed.
    expect(Currency.fromCode('USD')).toBe(Currency.fromCode('usd'));
  });

  it('carries the decimal exponent of each currency', () => {
    expect(Currency.fromCode('USD').decimalPlaces).toBe(2);
    expect(Currency.fromCode('JPY').decimalPlaces).toBe(0);
  });

  it('refuses a currency it does not support', () => {
    // Better to fail here than to silently assume two decimal places.
    expect(() => Currency.fromCode('XXX')).toThrow(UnsupportedCurrencyError);
  });
});
