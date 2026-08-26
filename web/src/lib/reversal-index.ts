import { useSyncExternalStore } from 'react';

export interface ReversalLink {
  // The compensating entry the ledger wrote.
  entryId: string;
  // The entry it undoes.
  reversalOf: string;
  postedAt: string;
  reason: string;
}

export interface ReversalIndex {
  byOriginal: ReadonlyMap<string, ReversalLink>;
  byReversal: ReadonlyMap<string, ReversalLink>;
}

// A statement line carries no `reversalOf` — the only response that ever names
// the pair is the one from POST /v1/transfers/reversals. So the link lives
// here, for as long as the tab does: what this session watched happen. A
// reversal posted before the page loaded still shows up as its own REVERSAL
// line, because that is genuinely all the API said about it.
const EMPTY: ReversalIndex = { byOriginal: new Map(), byReversal: new Map() };

let snapshot: ReversalIndex = EMPTY;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ReversalIndex {
  return snapshot;
}

function publish(next: ReversalIndex): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function recordReversal(link: ReversalLink): void {
  publish({
    byOriginal: new Map(snapshot.byOriginal).set(link.reversalOf, link),
    byReversal: new Map(snapshot.byReversal).set(link.entryId, link),
  });
}

// Whatever the previous identity watched happen, this one did not.
export function clearReversalIndex(): void {
  if (snapshot !== EMPTY) publish(EMPTY);
}

export function useReversalIndex(): ReversalIndex {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
