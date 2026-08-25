import { QueryRunner } from 'typeorm';
import { JournalRepository } from '@/modules/ledger/domain/ports/journal.repository';
import { JournalEntry } from '@/modules/ledger/domain/entities/journal-entry';
import {
  ChainVerification,
  GENESIS_HASH,
  SealableEntry,
  SealedRecord,
  chainHash,
  sealableFromEntry,
  verifyChain,
} from '@/modules/ledger/domain/services/hash-chain';
import {
  JournalEntryMapper,
  JournalEntryRow,
  PostingRow,
} from '@/modules/ledger/infrastructure/persistence/mappers/journal-entry.mapper';
import {
  EntryAlreadyReversedError,
  IncompleteExchangeRateError,
  NonPositiveAmountError,
} from '@/modules/ledger/domain/errors';

// One arbitrary but fixed key. Every append takes it, which is what gives
// the chain a single, ordered tail.
const CHAIN_LOCK_KEY = 8_270_144_501;

const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

function translateWriteFailure(error: unknown, entryId: string): unknown {
  const driverError = error as { code?: string; constraint?: string };

  if (driverError?.code === CHECK_VIOLATION) {
    switch (driverError.constraint) {
      case 'postings_amount_minor_check':
        return new NonPositiveAmountError(
          `a posting of entry ${entryId} was rejected by the database`,
        );
      case 'fx_fields_together':
        return new IncompleteExchangeRateError(entryId);
    }
  }

  if (
    driverError?.code === UNIQUE_VIOLATION &&
    driverError.constraint === 'journal_entries_reversed_once'
  ) {
    // The partial unique index on reversal_of is what makes "reverse once" a
    // property of the data rather than a race between two callers.
    return new EntryAlreadyReversedError(entryId);
  }

  return error;
}

export class PostgresJournalRepository implements JournalRepository {
  constructor(private readonly queryRunner: QueryRunner) {}

  async append(entry: JournalEntry): Promise<void> {
    const entryRow = JournalEntryMapper.toEntryRow(entry);
    const postingRows = JournalEntryMapper.toPostingRows(entry);

    try {
      // Serialises appends against each other so two entries cannot claim the
      // same predecessor. Released at commit. See the throughput note in the
      // README: this is the cost of a single chain.
      await this.queryRunner.query('SELECT pg_advisory_xact_lock($1)', [
        CHAIN_LOCK_KEY,
      ]);

      const tail: { hash: string | null }[] = await this.queryRunner.query(
        `SELECT hash FROM journal_entries ORDER BY sequence DESC LIMIT 1`,
      );
      const previousHash = tail[0]?.hash ?? GENESIS_HASH;
      const hash = chainHash(previousHash, sealableFromEntry(entry));
      await this.queryRunner.query(
        `INSERT INTO journal_entries (
                    id,
                    type,
                    occurred_at,
                    actor_id,
                    reference,
                    idempotency_key,
                    fx_rate_scaled,
                    fx_from,
                    fx_to,
                    reversal_of,
                    prev_hash,
                    hash
                )
                VALUES (
                    $1,
                    $2,
                    $3,
                    $4,
                    $5,
                    $6,
                    $7,
                    $8,
                    $9,
                    $10,
                    $11,
                    $12
                )`,
        [
          entryRow.id,
          entryRow.type,
          entryRow.occurred_at,
          entryRow.actor_id,
          entryRow.reference,
          entryRow.idempotency_key,
          entryRow.fx_rate_scaled,
          entryRow.fx_from,
          entryRow.fx_to,
          entryRow.reversal_of,
          previousHash,
          hash,
        ],
      );

      for (const posting of postingRows) {
        await this.queryRunner.query(
          `INSERT INTO postings (
                        entry_id,
                        account_id,
                        direction,
                        amount_minor,
                        currency,
                        position
                    )
                    VALUES (
                        $1,
                        $2,
                        $3,
                        $4,
                        $5,
                        $6
                    )`,
          [
            posting.entry_id,
            posting.account_id,
            posting.direction,
            posting.amount_minor,
            posting.currency,
            posting.position,
          ],
        );
      }
    } catch (error) {
      throw translateWriteFailure(error, entry.id);
    }
  }

  async findById(id: string): Promise<JournalEntry | null> {
    const entryRows: JournalEntryRow[] = await this.queryRunner.query(
      `SELECT
                    id,
                    type,
                    occurred_at,
                    actor_id,
                    reference,
                    idempotency_key,
                    fx_rate_scaled,
                    fx_from,
                    fx_to,
                    reversal_of
                FROM journal_entries
                WHERE id = $1`,
      [id],
    );
    if (entryRows.length === 0) {
      return null;
    }
    const postingRows: PostingRow[] = await this.queryRunner.query(
      `SELECT
                    id,
                    entry_id,
                    account_id,
                    direction,
                    amount_minor,
                    currency,
                    position
                FROM postings
                WHERE entry_id = $1
                ORDER BY position`,
      [id],
    );
    return JournalEntryMapper.toDomain(entryRows[0], postingRows);
  }

  async verifyHashChain(): Promise<ChainVerification> {
    const rows: {
      id: string;
      type: string;
      occurred_at: Date;
      actor_id: string;
      reference: string | null;
      fx_rate_scaled: string | null;
      reversal_of: string | null;
      sequence: string;
      prev_hash: string;
      hash: string;
    }[] = await this.queryRunner.query(
      `SELECT id, type, occurred_at, actor_id, reference,
              fx_rate_scaled, reversal_of, sequence, prev_hash, hash
         FROM journal_entries
        ORDER BY sequence`,
    );
    if (rows.length === 0) return { entriesVerified: 0, breaks: [] };

    const postingRows: {
      entry_id: string;
      account_id: string;
      direction: string;
      amount_minor: string;
      currency: string;
    }[] = await this.queryRunner.query(
      `SELECT entry_id, account_id, direction, amount_minor, currency
         FROM postings
        WHERE entry_id = ANY($1)
        ORDER BY entry_id, position`,
      [rows.map((row) => row.id)],
    );

    const byEntry = new Map<string, SealableEntry['postings']>();
    for (const posting of postingRows) {
      const sealable = {
        accountId: posting.account_id,
        direction: posting.direction,
        amountMinor: posting.amount_minor,
        currency: posting.currency,
      };
      const bucket = byEntry.get(posting.entry_id);
      if (bucket) bucket.push(sealable);
      else byEntry.set(posting.entry_id, [sealable]);
    }

    // Built from the rows, never from a rehydrated entity: rehydrating
    // re-checks the invariant, and a tampered entry is precisely the one that
    // no longer satisfies it.
    const sealed: SealedRecord[] = rows.map((row) => ({
      entry: {
        id: row.id,
        type: row.type,
        occurredAt: new Date(row.occurred_at).toISOString(),
        actorId: row.actor_id,
        reference: row.reference ?? '',
        reversalOf: row.reversal_of ?? '',
        exchangeRateScaled: row.fx_rate_scaled ?? '',
        postings: byEntry.get(row.id) ?? [],
      },
      sequence: Number(row.sequence),
      previousHash: row.prev_hash,
      hash: row.hash,
    }));

    return verifyChain(sealed);
  }

  async hasReversal(entryId: string): Promise<boolean> {
    const rows: { exists: boolean }[] = await this.queryRunner.query(
      `SELECT EXISTS (
                SELECT 1 FROM journal_entries WHERE reversal_of = $1
            ) AS exists`,
      [entryId],
    );
    return rows[0].exists;
  }

  async findByAccount(
    accountId: string,
    limit: number,
    before?: Date,
  ): Promise<JournalEntry[]> {
    const entryRows: JournalEntryRow[] = await this.queryRunner.query(
      `SELECT DISTINCT
                    je.id,
                    je.type,
                    je.occurred_at,
                    je.actor_id,
                    je.reference,
                    je.idempotency_key,
                    je.fx_rate_scaled,
                    je.fx_from,
                    je.fx_to,
                    je.reversal_of
                FROM journal_entries je
                INNER JOIN postings p
                    ON p.entry_id = je.id
                WHERE p.account_id = $1
                   AND ($2::timestamptz IS NULL OR je.occurred_at < $2)
                ORDER BY je.occurred_at DESC, je.id DESC
                LIMIT $3`,
      [accountId, before ?? null, limit],
    );
    if (entryRows.length === 0) return [];

    const entryIds = entryRows.map((row) => row.id);
    const postingRows: PostingRow[] = await this.queryRunner.query(
      `SELECT
                    id,
                    entry_id,
                    account_id,
                    direction,
                    amount_minor,
                    currency,
                    position
                FROM postings
                WHERE entry_id = ANY($1)
                ORDER BY entry_id, position`,
      [entryIds],
    );

    const postingsByEntry = new Map<string, PostingRow[]>();
    for (const posting of postingRows) {
      const postings = postingsByEntry.get(posting.entry_id);
      if (postings) {
        postings.push(posting);
      } else {
        postingsByEntry.set(posting.entry_id, [posting]);
      }
    }

    return entryRows.map((entryRow) =>
      JournalEntryMapper.toDomain(
        entryRow,
        postingsByEntry.get(entryRow.id) ?? [],
      ),
    );
  }
}
