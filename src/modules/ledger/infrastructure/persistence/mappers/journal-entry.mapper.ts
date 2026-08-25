import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { Money } from '@/shared/kernel/money';
import {
  EntryMetadata,
  JournalEntry,
  toEntryType,
} from '@/modules/ledger/domain/entities/journal-entry';
import { Posting } from '../../../domain/entities/posting';
import {
  Direction,
  toDirection,
} from '@/modules/ledger/domain/value-objects/direction';

export interface JournalEntryRow {
  id: string;
  type: string;
  occurred_at: Date;
  actor_id: string;
  reference: string | null;
  idempotency_key: string | null;
  fx_rate_scaled: string | null;
  fx_from: string | null;
  fx_to: string | null;
  reversal_of: string | null;
}

export interface PostingRow {
  id: string;
  entry_id: string;
  account_id: string;
  direction: string;
  amount_minor: string;
  currency: string;
  position: number;
}

export interface PostingInsertRow {
  entry_id: string;
  account_id: string;
  direction: Direction;
  amount_minor: string;
  currency: string;
  position: number;
}

export const JournalEntryMapper = {
  toDomain(entryRow: JournalEntryRow, postingRows: PostingRow[]): JournalEntry {
    const metadata: EntryMetadata = {
      type: toEntryType(entryRow.type),
      actorId: entryRow.actor_id,
      reference: entryRow.reference ?? undefined,
      idempotencyKey: entryRow.idempotency_key ?? undefined,
      reversalOf: entryRow.reversal_of ?? undefined,
    };

    if (
      entryRow.fx_rate_scaled !== null &&
      entryRow.fx_from !== null &&
      entryRow.fx_to !== null
    ) {
      metadata.exchangeRate = ExchangeRate.fromScaled(
        BigInt(entryRow.fx_rate_scaled),
        Currency.fromCode(entryRow.fx_from),
        Currency.fromCode(entryRow.fx_to),
      );
    }

    const postings = [...postingRows]
      .sort((a, b) => a.position - b.position)
      .map((row) =>
        Posting.create({
          accountId: row.account_id,
          direction: toDirection(row.direction),
          amount: Money.fromMinorUnits(
            BigInt(row.amount_minor),
            Currency.fromCode(row.currency),
          ),
        }),
      );

    return JournalEntry.rehydrate({
      id: entryRow.id,
      postings,
      occurredAt: new Date(entryRow.occurred_at),
      metadata,
    });
  },

  toEntryRow(entry: JournalEntry): JournalEntryRow {
    const rate = entry.metadata.exchangeRate;

    return {
      id: entry.id,
      type: entry.metadata.type,
      occurred_at: entry.occurredAt,
      actor_id: entry.metadata.actorId,
      reference: entry.metadata.reference ?? null,
      idempotency_key: entry.metadata.idempotencyKey ?? null,
      fx_rate_scaled: rate?.scaledRate.toString() ?? null,
      fx_from: rate?.from.code ?? null,
      fx_to: rate?.to.code ?? null,
      reversal_of: entry.metadata.reversalOf ?? null,
    };
  },

  toPostingRows(entry: JournalEntry): PostingInsertRow[] {
    return entry.postings.map((posting, position) => ({
      entry_id: entry.id,
      account_id: posting.accountId,
      direction: posting.direction,
      amount_minor: posting.amount.minorUnits.toString(),
      currency: posting.amount.currency.code,
      position,
    }));
  },
};
