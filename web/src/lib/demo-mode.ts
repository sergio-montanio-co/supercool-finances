import { useSyncExternalStore } from 'react';

// The API exposes no route that reports whether demo mode is on, so this is
// declared at build time. It defaults to on because that is what this client
// is for — a deployment pointed at an API without demo mode sets
// `VITE_DEMO_MODE=false`.
const DECLARED = import.meta.env.VITE_DEMO_MODE !== 'false';

let demoMode = DECLARED;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return demoMode;
}

// `POST /v1/auth/tokens` is demo-only and answers 403 when demo mode is off, so
// every sign-in and every silent re-mint settles the question — a build flag
// that has drifted from the server corrects itself within one token's life.
//
// The tamper route's 404 is deliberately not used for this: a missing account
// and a missing route are the same 404 with the same problem type, and reading
// them apart would mean sniffing the detail string.
export function observeTokenIssuance(allowed: boolean): void {
  if (demoMode === allowed) return;
  demoMode = allowed;
  for (const listener of listeners) listener();
}

export function resetDemoMode(): void {
  observeTokenIssuance(DECLARED);
}

export function useDemoMode(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
