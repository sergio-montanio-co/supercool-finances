import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type { CashMovementResult, Money } from '@/lib/api/types';
import { balancesOf, invalidateTouchedAccounts } from '@/lib/query-invalidation';

export interface CashMovementVariables {
  accountId: string;
  amount: Money;
  reference?: string;
  // Minted once per submit by `useIdempotencyKey`, reused on every retry.
  idempotencyKey: string;
}

function useCashMovement(
  post: (
    accountId: string,
    body: { amount: Money; reference?: string },
    idempotencyKey: string,
  ) => Promise<CashMovementResult>,
): UseMutationResult<CashMovementResult, Error, CashMovementVariables> {
  const queryClient = useQueryClient();

  return useMutation({
    // No optimistic update: the server is the authority on a balance, and a
    // number that might be rolled back is the wrong trade in a ledger.
    mutationFn: ({ accountId, amount, reference, idempotencyKey }) =>
      post(accountId, { amount, reference }, idempotencyKey),
    onSuccess: async (result, variables) => {
      await invalidateTouchedAccounts(
        queryClient,
        balancesOf(variables.accountId, result.balance),
      );
    },
  });
}

export function useDeposit() {
  return useCashMovement(api.deposit);
}

export function useWithdraw() {
  return useCashMovement(api.withdraw);
}
