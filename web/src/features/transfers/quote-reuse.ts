import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { attempt, type Attempt } from '@/lib/api/attempt';
import { api } from '@/lib/api/endpoints';
import type { FxTransferInput, FxTransferResult } from '@/lib/api/types';

export type FxAttempt = Attempt<FxTransferResult>;

export interface QuoteReuseVariables {
  input: FxTransferInput;
  idempotencyKey: string;
}

// Posting a quote that has already been consumed. A price is honoured once, so
// the ledger answers 409 QUOTE_ALREADY_USED — and because that refusal is the
// point of the control rather than an accident, it comes back as a value the
// screen can render rather than as an exception the toast layer would swallow.
//
// A fresh idempotency key every time, deliberately: reusing the confirm's key
// would make this a replay of the successful transfer and hide the refusal
// behind the very mechanism the other demo is about.
export function useQuoteReuse(): UseMutationResult<
  FxAttempt,
  Error,
  QuoteReuseVariables
> {
  return useMutation({
    mutationFn: ({ input, idempotencyKey }) =>
      attempt(() => api.fxTransfer(input, idempotencyKey)),
  });
}
