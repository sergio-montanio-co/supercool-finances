import { useMutation, type UseMutationResult } from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type { Quote, QuoteInput } from '@/lib/api/types';

// Quotes are a mutation, not a query, and that is the point: a quote is
// single-use and expires, so there is nothing to cache and nothing to share
// between two callers. Every request is a new promise at a new rate.
export function useRequestQuote(): UseMutationResult<Quote, Error, QuoteInput> {
  return useMutation({
    mutationFn: (input) => api.quote(input),
  });
}
