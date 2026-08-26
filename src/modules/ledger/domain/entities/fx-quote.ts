import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';

import {
  QuoteAlreadyUsedError,
  QuoteCurrencyMismatchError,
  QuoteExpiredError,
} from '../errors';

export interface FxQuoteProps {
  id: string;
  rate: ExchangeRate;
  quotedAt: Date;
  expiresAt: Date;
  consumedAt?: Date;
  consumedByEntry?: string;
}

// A price the bank committed to for a bounded window.
export class FxQuote {
  private constructor(
    readonly id: string,
    readonly rate: ExchangeRate,
    readonly quotedAt: Date,
    readonly expiresAt: Date,
    readonly consumedAt?: Date,
    readonly consumedByEntry?: string,
  ) {
    Object.freeze(this);
  }

  static issue(props: FxQuoteProps): FxQuote {
    return new FxQuote(
      props.id,
      props.rate,
      new Date(props.quotedAt.getTime()),
      new Date(props.expiresAt.getTime()),
    );
  }

  static rehydrate(props: FxQuoteProps): FxQuote {
    return new FxQuote(
      props.id,
      props.rate,
      new Date(props.quotedAt.getTime()),
      new Date(props.expiresAt.getTime()),
      props.consumedAt ? new Date(props.consumedAt.getTime()) : undefined,
      props.consumedByEntry,
    );
  }

  get isConsumed(): boolean {
    return this.consumedAt !== undefined;
  }

  isExpiredAt(instant: Date): boolean {
    return instant.getTime() >= this.expiresAt.getTime();
  }

  secondsRemainingAt(instant: Date): number {
    return Math.max(
      0,
      Math.ceil((this.expiresAt.getTime() - instant.getTime()) / 1000),
    );
  }

  // Every reason a quote cannot price a movement, in one place.
  assertUsableAt(instant: Date, from: Currency, to: Currency): void {
    if (this.isConsumed) {
      throw new QuoteAlreadyUsedError(this.id, this.consumedByEntry);
    }
    if (this.isExpiredAt(instant)) {
      throw new QuoteExpiredError(this.id, this.expiresAt.toISOString());
    }
    if (!this.rate.from.equals(from) || !this.rate.to.equals(to)) {
      throw new QuoteCurrencyMismatchError(
        this.id,
        `${this.rate.from.code}->${this.rate.to.code}`,
        `${from.code}->${to.code}`,
      );
    }
  }
}
