import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { ProblemError } from './api/problem';

const isClientError = (error: unknown): boolean =>
  error instanceof ProblemError && error.status >= 400 && error.status < 500;

export interface QueryClientOptions {
  onError?: (error: unknown) => void;
}

// Reads retry twice; a 4xx is never retried because the request itself is what
// the server refused. Writes never retry automatically — that decision belongs
// to the caller, which is the entire reason the Idempotency-Key exists.
export function createQueryClient(options: QueryClientOptions = {}) {
  const report = options.onError;

  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        // A refused read is always about the resource the screen is showing,
        // so the screen explains it. A toast would say the same thing twice
        // and outlive the page that gave it meaning.
        if (error instanceof ProblemError && error.status === 403) return;
        report?.(error);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error) => {
        // Field-level errors belong on the form's inputs; the form maps them.
        if (error instanceof ProblemError && error.belongsOnField) return;
        report?.(error);
      },
    }),
    defaultOptions: {
      queries: {
        // Per-query staleTime is the strategy; see lib/query-keys.ts.
        staleTime: 0,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) =>
          !isClientError(error) && failureCount < 2,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}
