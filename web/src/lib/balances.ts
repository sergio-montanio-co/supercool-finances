import type { Balances } from './api/types';

// JSON object key order is whatever the server happened to serialise, and the
// ledger makes no promise about it — a transfer and its replay came back with
// the same two accounts the other way round.
//
// That is fine for data and wrong for a demo built on comparison: two
// responses that report identical balances have to render as identical lists,
// or the viewer reads a difference into the ordering. Sort by account id and
// the pair lines up.
export function orderedBalances(balances: Balances): [string, string][] {
  return Object.entries(balances).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
}
