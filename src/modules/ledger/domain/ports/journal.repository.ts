import { JournalEntry } from '../entities/journal-entry';

export interface JournalRepository {
  // Update and delete does not exist
  append(entry: JournalEntry): Promise<void>;
  findById(id: string): Promise<JournalEntry | null>;
  findByAccount(
    accountId: string,
    limit: number,
    before?: Date,
  ): Promise<JournalEntry[]>;
}
