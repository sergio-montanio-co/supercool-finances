import type { QueryClient } from '@tanstack/react-query';

import type { Balances } from './api/types';
import { queryKeys } from './query-keys';

// Invalidate exactly what moved. Every write answers with the balance of every
// account it touched, so the response *is* the invalidation set — guessing
// wider refetches other customers' data and hides entries that touched an
// account we did not expect.
export async function invalidateTouchedAccounts(
  queryClient: QueryClient,
  balances: Balances,
): Promise<void> {
  await Promise.all(
    Object.keys(balances).flatMap((accountId) => [
      queryClient.invalidateQueries({ queryKey: queryKeys.balance(accountId) }),
      // Prefix key: every page of this statement, and only this account's.
      queryClient.invalidateQueries({
        queryKey: queryKeys.statements(accountId),
      }),
    ]),
  );
}

// Cash movements report a single balance; normalise to the same shape.
export function balancesOf(accountId: string, balance: string): Balances {
  return { [accountId]: balance };
}
