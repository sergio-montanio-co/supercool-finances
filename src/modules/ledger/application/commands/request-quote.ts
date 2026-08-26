import { Currency } from '@/shared/kernel/currency';
import { Clock } from '@/shared/kernel/ports/clock';
import { IdGenerator } from '@/shared/kernel/ports/id-generator';

import { FxQuote } from '../../domain/entities/fx-quote';
import { SameCurrencyQuoteError } from '../../domain/errors';
import { RateProvider } from '../../domain/ports/rate-provider';
import { UnitOfWork } from '../../domain/ports/unit-of-work';

export interface RequestQuoteCommand {
  fromCurrency: string;
  toCurrency: string;
}

export interface QuoteResult {
  quoteId: string;
  fromCurrency: string;
  toCurrency: string;
  rate: string;
  quotedAt: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export class RequestQuoteHandler {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly rates: RateProvider,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly ttlSeconds: number,
  ) {}

  async execute(command: RequestQuoteCommand): Promise<QuoteResult> {
    const from = Currency.fromCode(command.fromCurrency);
    const to = Currency.fromCode(command.toCurrency);

    if (from.equals(to)) {
      throw new SameCurrencyQuoteError(from.code);
    }

    const rate = await this.rates.quote(from, to);
    const quotedAt = this.clock.now();
    const quote = FxQuote.issue({
      id: this.ids.next(),
      rate,
      quotedAt,
      expiresAt: new Date(quotedAt.getTime() + this.ttlSeconds * 1000),
    });

    await this.unitOfWork.withTransaction((context) =>
      context.quotes.issue(quote),
    );

    return {
      quoteId: quote.id,
      fromCurrency: from.code,
      toCurrency: to.code,
      rate: quote.rate.toDecimalString(),
      quotedAt: quote.quotedAt.toISOString(),
      expiresAt: quote.expiresAt.toISOString(),
      expiresInSeconds: quote.secondsRemainingAt(quotedAt),
    };
  }
}
