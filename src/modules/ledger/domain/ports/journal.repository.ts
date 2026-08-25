import { JournalEntry } from '../entities/journal-entry';
import type { ChainVerification } from '../services/hash-chain';

export interface JournalRepository {
  append(entry: JournalEntry): Promise<void>;
  findById(id: string): Promise<JournalEntry | null>;
  hasReversal(entryId: string): Promise<boolean>;
  verifyHashChain(): Promise<ChainVerification>;
  findByAccount(
    accountId: string,
    limit: number,
    before?: Date,
  ): Promise<JournalEntry[]>;
}
