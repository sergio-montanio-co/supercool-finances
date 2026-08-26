import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type {
  FxTransferInput,
  FxTransferResult,
  ReversalInput,
  ReversalResult,
  TransferInput,
  TransferResult,
} from '@/lib/api/types';
import { invalidateTouchedAccounts } from '@/lib/query-invalidation';

export type TransferVariables = TransferInput & { idempotencyKey: string };
export type FxTransferVariables = FxTransferInput & { idempotencyKey: string };
export type ReversalVariables = ReversalInput & { idempotencyKey: string };

export function useTransfer(): UseMutationResult<
  TransferResult,
  Error,
  TransferVariables
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idempotencyKey, ...body }) =>
      api.transfer(body, idempotencyKey),
    // The response names every account that moved. That list is the
    // invalidation set — nothing else in the cache is known to be wrong.
    onSuccess: async (result) => {
      await invalidateTouchedAccounts(queryClient, result.balances);
    },
  });
}

export function useFxTransfer(): UseMutationResult<
  FxTransferResult,
  Error,
  FxTransferVariables
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idempotencyKey, ...body }) =>
      api.fxTransfer(body, idempotencyKey),
    onSuccess: async (result) => {
      await invalidateTouchedAccounts(queryClient, result.balances);
    },
  });
}

export function useReversal(): UseMutationResult<
  ReversalResult,
  Error,
  ReversalVariables
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ idempotencyKey, ...body }) =>
      api.reverse(body, idempotencyKey),
    onSuccess: async (result) => {
      await invalidateTouchedAccounts(queryClient, result.balances);
    },
  });
}
