/**
 * What the caller should do with a request that carries an idempotency key.
 */
export type IdempotencyOutcome =
  /** This caller owns the operation; execute it. */
  | { kind: 'PROCEED' }
  /** Already completed with this exact payload; return the stored response. */
  | { kind: 'REPLAY'; response: unknown }
  /** The same key is still executing elsewhere; the caller should retry. */
  | { kind: 'IN_FLIGHT' }
  /** The same key was used with a different payload; refuse it. */
  | { kind: 'CONFLICT' };

/**
 * Idempotency is part of the ledger's transactional boundary, not a caching
 * concern: the claim, the postings and the completion must commit or roll back
 * together. If the record could commit while the entry rolled back, a retry
 * would be answered with a success for money that never moved.
 */
export interface IdempotencyStore {
  claim(key: string, requestHash: string): Promise<IdempotencyOutcome>;
  complete(key: string, response: unknown, entryId?: string): Promise<void>;
}
