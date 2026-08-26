import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { attempt, type Attempt } from '@/lib/api/attempt';
import { api } from '@/lib/api/endpoints';
import type { TransferInput, TransferResult } from '@/lib/api/types';
import { invalidateTouchedAccounts } from '@/lib/query-invalidation';

export type TransferAttempt = Attempt<TransferResult>;

export interface ReplayRun {
  idempotencyKey: string;
  first: TransferResult;
  second: TransferAttempt;
}

export interface ReplayVariables {
  input: TransferInput;
  idempotencyKey: string;
}

// The same request, twice, under one key. Sequential rather than concurrent on
// purpose: two in flight at once is a different story — the ledger answers the
// loser with IDEMPOTENT_REQUEST_IN_FLIGHT (409) — and what this control is
// about is the replay, where the second request arrives after the first has
// been recorded and is handed that record.
export function useSendTwice(): UseMutationResult<
  ReplayRun,
  Error,
  ReplayVariables
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ input, idempotencyKey }) => {
      const first = await api.transfer(input, idempotencyKey);
      const second = await attempt(() => api.transfer(input, idempotencyKey));
      return { idempotencyKey, first, second };
    },
    // Only the first response is invalidated against. The second reports the
    // same balances by construction; if it did not, the ledger would be the
    // thing that is broken, and the verdict on screen says so.
    onSuccess: async (run) => {
      await invalidateTouchedAccounts(queryClient, run.first.balances);
    },
  });
}

// The forgotten case: a key that has already been spent, re-sent with a
// different payload. The ledger refuses rather than replaying, because the
// stored response answers a question this request is not asking.
export function useSameKeyConflict(): UseMutationResult<
  TransferAttempt,
  Error,
  ReplayVariables
> {
  return useMutation({
    mutationFn: ({ input, idempotencyKey }) =>
      attempt(() => api.transfer(input, idempotencyKey)),
  });
}
