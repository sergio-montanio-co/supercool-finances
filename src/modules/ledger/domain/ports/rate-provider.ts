import type { Currency } from '@/shared/kernel/currency';
import type { ExchangeRate } from '@/shared/kernel/exchange-rate';

// Where a price comes from. A real desk would put a feed and a spread here.
export interface RateProvider {
  quote(from: Currency, to: Currency): Promise<ExchangeRate>;
}
