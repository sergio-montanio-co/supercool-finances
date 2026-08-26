import {
  useMutation,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type { TamperKind, TamperResult } from '@/lib/api/types';
import { queryKeys } from '@/lib/query-keys';

export interface TamperVariables {
  kind: TamperKind;
  target: string;
}

// Demo only. Tampering writes behind the ledger's back, so unlike a posting it
// cannot say which accounts moved — the reconciliation report is what finds
// out, and that is exactly what this exists to demonstrate.
export function useTamper(): UseMutationResult<
  TamperResult,
  Error,
  TamperVariables
> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input) => api.tamper(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKeys.reconciliation(),
      });
    },
  });
}
