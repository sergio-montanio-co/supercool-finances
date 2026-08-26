import {
  useInfiniteQuery,
  useQuery,
  type UseInfiniteQueryResult,
  type InfiniteData,
  type UseQueryResult,
} from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type { Balance, StatementLine, StatementParams } from '@/lib/api/types';
import { queryKeys, staleTimes } from '@/lib/query-keys';

// Balances are never served stale. A balance the customer reads is a balance
// they will act on, and money they do not have is not a rendering bug.
export function useBalance(
  accountId: string,
  enabled = true,
): UseQueryResult<Balance> {
  return useQuery({
    queryKey: queryKeys.balance(accountId),
    queryFn: ({ signal }) => api.balance(accountId, signal),
    staleTime: staleTimes.balance,
    enabled: enabled && accountId.length > 0,
  });
}

// The statement is append-only: a line never changes once written, only newer
// ones arrive. Thirty seconds of staleness costs nothing and saves a refetch
// every time the user comes back to the tab.
export function useStatement(
  accountId: string,
  params: StatementParams = {},
  enabled = true,
): UseQueryResult<StatementLine[]> {
  return useQuery({
    queryKey: queryKeys.statement(accountId, params),
    queryFn: ({ signal }) => api.statement(accountId, params, signal),
    staleTime: staleTimes.statement,
    enabled: enabled && accountId.length > 0,
  });
}

// One screenful. Small enough that "load older" is a real interaction rather
// than decoration, well inside the API's 1..200 clamp.
export const STATEMENT_PAGE_SIZE = 25;

// Cursor pagination on `before`. The API returns newest first and this hook
// never reorders it: the cursor is the `occurredAt` of the oldest line we
// hold, and `before` is exclusive, so pages meet without overlapping.
//
// A short page means the account has nothing older, so there is no cursor to
// follow — asking again would only re-read the same tail.
export function useStatementPages(
  accountId: string,
  enabled = true,
): UseInfiniteQueryResult<InfiniteData<StatementLine[]>, Error> {
  return useInfiniteQuery({
    queryKey: queryKeys.statementPages(accountId),
    queryFn: ({ pageParam, signal }) =>
      api.statement(
        accountId,
        { limit: STATEMENT_PAGE_SIZE, before: pageParam },
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: StatementLine[]): string | undefined =>
      lastPage.length < STATEMENT_PAGE_SIZE
        ? undefined
        : lastPage[lastPage.length - 1]?.occurredAt,
    staleTime: staleTimes.statement,
    enabled: enabled && accountId.length > 0,
  });
}
