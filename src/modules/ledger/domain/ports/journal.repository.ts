import { JournalEntry } from '../entities/journal-entry';

export interface JournalRepository {
  // Update and delete does not exist
  append(entry: JournalEntry): Promise<void>;
  findById(id: string): Promise<JournalEntry | null>;
  /**
   * Whether a reversal already exists for this entry.
   *
   * A precondition of reversing, not a race guard: the unique index on
   * `reversal_of` is what makes concurrent attempts safe. This is what makes
   * the ordinary second attempt say so plainly.
   */
  hasReversal(entryId: string): Promise<boolean>;
  findByAccount(
    accountId: string,
    limit: number,
    before?: Date,
  ): Promise<JournalEntry[]>;
}
