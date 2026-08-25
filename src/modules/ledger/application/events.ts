import { JournalEntry } from '../domain/entities/journal-entry';
import { OutboxEvent } from '../domain/ports/outbox.repository';

export const ENTRY_POSTED = 'ledger.entry.posted';

export function entryPosted(entry: JournalEntry, eventId: string): OutboxEvent {
  return {
    id: eventId,
    entryId: entry.id,
    type: ENTRY_POSTED,
    payload: entry.toJSON() as unknown as Record<string, unknown>,
  };
}
