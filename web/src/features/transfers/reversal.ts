import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { attempt, type Attempt } from '@/lib/api/attempt';
import { api } from '@/lib/api/endpoints';
import type { ReversalResult } from '@/lib/api/types';
import { invalidateTouchedAccounts } from '@/lib/query-invalidation';
import { queryKeys } from '@/lib/query-keys';
import { recordReversal } from '@/lib/reversal-index';

export type ReversalAttempt = Attempt<ReversalResult>;

export interface ReverseEntryVariables {
  entryId: string;
  reason: string;
  idempotencyKey: string;
}

// Reversing twice is not a mistake to be hidden — it is the append-only rule
// answering out loud, so the 409 comes back as a value the row can render
// underneath itself instead of a toast that slides away.
export function useReverseEntry(): UseMutationResult<
  ReversalAttempt,
  Error,
  ReverseEntryVariables
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idempotencyKey, ...body }) =>
      attempt(() => api.reverse(body, idempotencyKey)),
    onSuccess: async (outcome, variables) => {
      if (outcome.outcome !== 'answered') return;

      recordReversal({
        entryId: outcome.result.entryId,
        reversalOf: outcome.result.reversalOf,
        postedAt: outcome.result.postedAt,
        reason: variables.reason,
      });

      await invalidateTouchedAccounts(queryClient, outcome.result.balances);
      // A compensating entry is two more postings in the book, so the last
      // reconciliation report is now describing a book that no longer exists.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.reconciliation(),
      });
    },
  });
}
