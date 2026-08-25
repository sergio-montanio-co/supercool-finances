import { createHash } from 'node:crypto';

import { LedgerContext } from '../domain/ports/unit-of-work';
import {
  IdempotencyConflictError,
  IdempotentRequestInFlightError,
} from '../domain/errors';

export function requestHash(request: unknown): string {
  return createHash('sha256').update(canonicalise(request)).digest('hex');
}

function canonicalise(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalise).join(',')}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalise(v)}`);

  return `{${entries.join(',')}}`;
}

export interface IdempotentOutcome<T> {
  result: T;
  replayed: boolean;
}

export async function runOnce<T extends { entryId?: string }>(
  context: LedgerContext,
  key: string,
  request: unknown,
  work: () => Promise<T>,
): Promise<IdempotentOutcome<T>> {
  const outcome = await context.idempotency.claim(key, requestHash(request));

  switch (outcome.kind) {
    case 'CONFLICT':
      throw new IdempotencyConflictError(key);

    case 'IN_FLIGHT':
      throw new IdempotentRequestInFlightError(key);

    case 'REPLAY':
      return { result: outcome.response as T, replayed: true };

    case 'PROCEED': {
      const result = await work();
      await context.idempotency.complete(key, result, result.entryId);
      return { result, replayed: false };
    }
  }
}
