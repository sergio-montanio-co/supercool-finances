import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { FxQuote } from '@/modules/ledger/domain/entities/fx-quote';

// The shape of an `fx_quotes` row: the table, not the model.
export interface FxQuoteRow {
  id: string;
  from_currency: string;
  to_currency: string;
  scaled_rate: string;
  quoted_at: Date;
  expires_at: Date;
  consumed_at: Date | null;
  consumed_by_entry: string | null;
}

export const FxQuoteMapper = {
  toDomain(row: FxQuoteRow): FxQuote {
    return FxQuote.rehydrate({
      id: row.id,
      rate: ExchangeRate.fromScaled(
        BigInt(row.scaled_rate),
        Currency.fromCode(row.from_currency),
        Currency.fromCode(row.to_currency),
      ),
      quotedAt: new Date(row.quoted_at),
      expiresAt: new Date(row.expires_at),
      consumedAt: row.consumed_at ? new Date(row.consumed_at) : undefined,
      consumedByEntry: row.consumed_by_entry ?? undefined,
    });
  },
};
