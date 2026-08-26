import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type { Reconciliation } from '@/lib/api/types';
import { queryKeys, staleTimes } from '@/lib/query-keys';

// Never cached. Reconciliation is a proof that the book is sound right now,
// and a proof that might be a minute old proves nothing.
export function useReconciliation(): UseQueryResult<Reconciliation> {
  return useQuery({
    queryKey: queryKeys.reconciliation(),
    queryFn: ({ signal }) => api.reconciliation(signal),
    staleTime: staleTimes.reconciliation,
  });
}
