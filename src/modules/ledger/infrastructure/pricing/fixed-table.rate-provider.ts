import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { RateProvider } from '@/modules/ledger/domain/ports/rate-provider';
import { UnsupportedCurrencyPairError } from '@/modules/ledger/domain/errors';

// Mid-market rates, frozen: a stand-in so the demo is reproducible.
const RATES: Readonly<Record<string, string>> = {
  'USD/MXN': '17.05000000',
  'MXN/USD': '0.05865103',
  'USD/EUR': '0.92000000',
  'EUR/USD': '1.08695652',
  'USD/JPY': '155.20000000',
  'JPY/USD': '0.00644330',
  'EUR/MXN': '18.53260870',
  'MXN/EUR': '0.05395889',
};

export class FixedTableRateProvider implements RateProvider {
  quote(from: Currency, to: Currency): Promise<ExchangeRate> {
    const rate = RATES[`${from.code}/${to.code}`];
    if (rate === undefined) {
      throw new UnsupportedCurrencyPairError(from.code, to.code);
    }
    return Promise.resolve(ExchangeRate.of(rate, from, to));
  }
}
