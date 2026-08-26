import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useTransfer } from '@/features/transfers/mutations';
import { createQueryClient } from '@/lib/query-client';
import { server } from '@/test/msw/server';

const BALANCES = {
  'customer:sergio:USD': '900.00',
  'customer:maria:USD': '1100.00',
};

describe('mutation invalidation', () => {
  it('invalidates exactly the accounts named in the response balances', async () => {
    server.use(
      http.post('*/v1/transfers', () =>
        HttpResponse.json(
          {
            entryId: '00000000-0000-4000-8000-000000000001',
            postedAt: '2026-08-25T12:00:00.000Z',
            amount: { amount: '100.00', currency: 'USD' },
            balances: BALANCES,
            replayed: false,
          },
          { status: 201 },
        ),
      ),
    );

    const queryClient = createQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useTransfer(), { wrapper });

    result.current.mutate({
      fromAccountId: 'customer:sergio:USD',
      toAccountId: 'customer:maria:USD',
      amount: { amount: '100.00', currency: 'USD' },
      idempotencyKey: 'a-key-long-enough',
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    const keys = invalidate.mock.calls.map(([filters]) =>
      JSON.stringify(filters?.queryKey),
    );

    // No more, no fewer: two accounts moved, so four keys — balance and
    // statement for each. A third account's cache is untouched.
    expect(keys.sort()).toEqual(
      [
        JSON.stringify(['balance', 'customer:sergio:USD']),
        JSON.stringify(['balance', 'customer:maria:USD']),
        JSON.stringify(['statement', 'customer:sergio:USD']),
        JSON.stringify(['statement', 'customer:maria:USD']),
      ].sort(),
    );
  });

  it('never retries a write, so the idempotency key stays the client’s decision', async () => {
    let attempts = 0;
    server.use(
      http.post('*/v1/transfers', () => {
        attempts += 1;
        return HttpResponse.json(
          {
            type: '/errors/500',
            title: 'Internal Server Error',
            status: 500,
            instance: '/v1/transfers',
            traceId: 'trace-1',
          },
          {
            status: 500,
            headers: { 'Content-Type': 'application/problem+json' },
          },
        );
      }),
    );

    const queryClient = createQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useTransfer(), { wrapper });

    result.current.mutate({
      fromAccountId: 'customer:sergio:USD',
      toAccountId: 'customer:maria:USD',
      amount: { amount: '100.00', currency: 'USD' },
      idempotencyKey: 'a-key-long-enough',
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    expect(attempts).toBe(1);
  });
});
