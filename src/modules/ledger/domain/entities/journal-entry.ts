import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { Posting } from './posting';
import { InvalidStoredValueError } from '../errors';
import { Direction } from '../value-objects/direction';
import {
  assertBalancedPerCurrency,
  currenciesIn,
  totalIn,
} from '../services/double-entry.validator';

export const EntryType = {
  DEPOSIT: 'DEPOSIT',
  WITHDRAWAL: 'WITHDRAWAL',
  TRANSFER: 'TRANSFER',
  FX_TRANSFER: 'FX_TRANSFER',
  REVERSAL: 'REVERSAL',
  ADJUSTMENT: 'ADJUSTMENT',
} as const;
export type EntryType = (typeof EntryType)[keyof typeof EntryType];

export function toEntryType(value: string): EntryType {
  if ((Object.values(EntryType) as string[]).includes(value)) {
    return value as EntryType;
  }
  throw new InvalidStoredValueError(
    'journal_entries.type',
    value,
    Object.values(EntryType),
  );
}

export interface EntryMetadata {
  type: EntryType;
  actorId: string;
  reference?: string;
  idempotencyKey?: string;
  exchangeRate?: ExchangeRate;
  reversalOf?: string;
}

export interface CreateJournalEntryProps {
  id: string;
  postings: Posting[];
  occurredAt: Date;
  metadata: EntryMetadata;
}

export class JournalEntry {
  private constructor(
    readonly id: string,
    readonly postings: readonly Posting[],
    readonly occurredAt: Date,
    readonly metadata: Readonly<EntryMetadata>,
  ) {
    Object.freeze(this);
  }

  static create(props: CreateJournalEntryProps): JournalEntry {
    assertBalancedPerCurrency(props.postings);

    return new JournalEntry(
      props.id,
      Object.freeze([...props.postings]),
      new Date(props.occurredAt.getTime()),
      Object.freeze({ ...props.metadata }),
    );
  }

  /**
   * Rehydratate, same as in Account Type.
   * If a entry was modified outside the application we want to catch it and throw an error.
   */
  static rehydrate(props: CreateJournalEntryProps): JournalEntry {
    return JournalEntry.create(props);
  }

  get currencies(): Currency[] {
    return currenciesIn(this.postings);
  }
  get isMultiCurrency(): boolean {
    return this.currencies.length > 1;
  }

  totalDebitsIn(currency: Currency): Money {
    return totalIn(this.postings, currency, Direction.DEBIT);
  }
  totalCreditsIn(currency: Currency): Money {
    return totalIn(this.postings, currency, Direction.CREDIT);
  }
  postingsFor(accountId: string): Posting[] {
    return this.postings.filter((posting) => posting.accountId === accountId);
  }

  /**
   * Accounts need to be sorted and without duplicates
   *
   * Order is a must, when persisting the file blockers will take that order
   */
  involvedAccountIds(): string[] {
    return [
      ...new Set(this.postings.map((posting) => posting.accountId)),
    ].sort();
  }
  reverse(
    newId: string,
    at: Date,
    actorId: string,
    reason: string,
  ): JournalEntry {
    return JournalEntry.create({
      id: newId,
      postings: this.postings.map((posting) => posting.reversed()),
      occurredAt: at,
      metadata: {
        type: EntryType.REVERSAL,
        actorId,
        reference: reason,
        reversalOf: this.id,
        exchangeRate: this.metadata.exchangeRate,
      },
    });
  }
  toJSON() {
    return {
      id: this.id,
      type: this.metadata.type,
      occurredAt: this.occurredAt.toISOString(),
      postings: this.postings.map((posting) => posting.toJSON()),
      metadata: {
        actorId: this.metadata.actorId,
        reference: this.metadata.reference,
        reversalOf: this.metadata.reversalOf,
        exchangeRate: this.metadata.exchangeRate?.toJSON(),
      },
    };
  }
}
