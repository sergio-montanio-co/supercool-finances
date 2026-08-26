import type { StatementParams } from './api/types';

// Keys are structural, not stringly-typed: the shape mirrors the resource
// tree, so `['statement', id]` is a prefix of every page of that statement and
// invalidating one account can never invalidate another.
export const queryKeys = {
  balance: (accountId: string) => ['balance', accountId] as const,
  statements: (accountId: string) => ['statement', accountId] as const,
  statement: (accountId: string, params: StatementParams = {}) =>
    ['statement', accountId, { before: params.before }] as const,
  // The paged read. Still under the `['statement', id]` prefix, so a movement
  // invalidates every page of it and nothing belonging to another account.
  statementPages: (accountId: string) =>
    ['statement', accountId, 'pages'] as const,
  // The newest handful for an account, read only to offer entry ids the
  // tamper controls can aim at. Still under the `['statement', id]` prefix.
  recentEntries: (accountId: string) =>
    ['statement', accountId, 'recent'] as const,
  reconciliation: () => ['reconciliation'] as const,
};

// The asymmetry is the strategy, not an accident of tuning.
export const staleTimes = {
  // A stale balance is money the customer does not have.
  balance: 0,
  // Append-only: an entry never changes once written, only new ones arrive.
  statement: 30_000,
  // A proof that might be a minute old proves nothing.
  reconciliation: 0,
} as const;
