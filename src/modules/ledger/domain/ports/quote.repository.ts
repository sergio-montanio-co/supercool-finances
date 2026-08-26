import type { FxQuote } from '../entities/fx-quote';

export interface QuoteRepository {
  issue(quote: FxQuote): Promise<void>;
  findById(id: string): Promise<FxQuote | null>;
  // Compare-and-set: false when another transaction consumed it first.
  consume(id: string, entryId: string, at: Date): Promise<boolean>;
}
