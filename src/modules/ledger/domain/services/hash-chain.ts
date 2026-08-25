import { createHash } from 'node:crypto';

import { JournalEntry } from '../entities/journal-entry';

// The chain has to start somewhere. A fixed genesis means the first entry is
// covered too, rather than being the one row nobody can verify.
export const GENESIS_HASH = '0'.repeat(64);

export interface SealablePosting {
  accountId: string;
  direction: string;
  amountMinor: string;
  currency: string;
}

export interface SealableEntry {
  id: string;
  type: string;
  occurredAt: string;
  actorId: string;
  reference: string;
  reversalOf: string;
  exchangeRateScaled: string;
  postings: SealablePosting[];
}

export function sealableFromEntry(entry: JournalEntry): SealableEntry {
  return {
    id: entry.id,
    type: entry.metadata.type,
    occurredAt: entry.occurredAt.toISOString(),
    actorId: entry.metadata.actorId,
    reference: entry.metadata.reference ?? '',
    reversalOf: entry.metadata.reversalOf ?? '',
    exchangeRateScaled: entry.metadata.exchangeRate?.scaledRate.toString() ?? '',
    postings: entry.postings.map((posting) => ({
      accountId: posting.accountId,
      direction: posting.direction,
      amountMinor: posting.amount.minorUnits.toString(),
      currency: posting.amount.currency.code,
    })),
  };
}

// Everything an auditor would care about, in a fixed order. Anything left out
// is a field somebody could change without breaking the chain.
export function canonicalEntry(entry: SealableEntry): string {
  const postings = entry.postings
    .map((posting) =>
      [
        posting.accountId,
        posting.direction,
        posting.amountMinor,
        posting.currency,
      ].join(':'),
    )
    .join('|');

  return [
    entry.id,
    entry.type,
    entry.occurredAt,
    entry.actorId,
    entry.reference,
    entry.reversalOf,
    entry.exchangeRateScaled,
    postings,
  ].join('\u0000');
}

export function chainHash(
  previousHash: string,
  entry: SealableEntry,
): string {
  return createHash('sha256')
    .update(previousHash)
    .update('\u0000')
    .update(canonicalEntry(entry))
    .digest('hex');
}

export interface ChainBreak {
  entryId: string;
  sequence: number;
  reason: 'CONTENT_ALTERED' | 'LINK_BROKEN';
  expected: string;
  found: string;
}

export interface ChainVerification {
  entriesVerified: number;
  breaks: ChainBreak[];
}

export interface SealedRecord {
  entry: SealableEntry;
  sequence: number;
  previousHash: string;
  hash: string;
}

// Two distinct failures, reported separately: a row whose content no longer
// matches its own hash, and a row whose link to its predecessor no longer
// holds. The first says somebody edited an entry; the second says somebody
// removed or reordered one.
export function verifyChain(sealed: SealedRecord[]): ChainVerification {
  const breaks: ChainBreak[] = [];
  let previousHash = GENESIS_HASH;

  for (const record of sealed) {
    if (record.previousHash !== previousHash) {
      breaks.push({
        entryId: record.entry.id,
        sequence: record.sequence,
        reason: 'LINK_BROKEN',
        expected: previousHash,
        found: record.previousHash,
      });
    }

    const recomputed = chainHash(record.previousHash, record.entry);
    if (recomputed !== record.hash) {
      breaks.push({
        entryId: record.entry.id,
        sequence: record.sequence,
        reason: 'CONTENT_ALTERED',
        expected: recomputed,
        found: record.hash,
      });
    }

    previousHash = record.hash;
  }

  return { entriesVerified: sealed.length, breaks };
}
