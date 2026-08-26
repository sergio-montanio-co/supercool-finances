import { useCallback, useReducer, useRef } from 'react';

import { uuidv4 } from './uuid';

export interface IdempotencyKey {
  // Send as the `Idempotency-Key` header.
  key: string;
  // Mint a fresh key. Call after a submit the user considers finished.
  reset: () => void;
}

// Key order must not change the signature: two payloads that differ only in
// property order are the same request, and retrying one must reuse the key.
function stableStringify(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`);

  return `{${entries.join(',')}}`;
}

// One key per submit, not per request: pressing "try again" after a timeout
// must reach the server under the same key, or the money moves twice. Only two
// things earn a new one — changed values (a different request now) and a
// successful submit (this one is spent).
export function useIdempotencyKey(payload?: unknown): IdempotencyKey {
  const signature = stableStringify(payload);
  const [generation, mint] = useReducer((n: number): number => n + 1, 0);

  const current = useRef<{
    signature: string;
    generation: number;
    key: string;
  } | null>(null);

  // Computed during render, not in an effect: the key must already exist the
  // first time a submit handler reads it.
  if (
    current.current === null ||
    current.current.signature !== signature ||
    current.current.generation !== generation
  ) {
    current.current = { signature, generation, key: uuidv4() };
  }

  const reset = useCallback(() => {
    mint();
  }, []);

  return { key: current.current.key, reset };
}
