import type { Currency } from './api/types';

// Mirrors the registry in `src/shared/kernel/currency.ts`. The API is the
// authority on scale; this copy exists so the amount input can refuse a
// keystroke the ledger would reject anyway, without a round trip.
const DECIMAL_PLACES: Readonly<Record<Currency, number>> = {
  USD: 2,
  MXN: 2,
  EUR: 2,
  GBP: 2,
  JPY: 0,
};

export function decimalPlacesOf(currency: Currency): number {
  return DECIMAL_PLACES[currency];
}
