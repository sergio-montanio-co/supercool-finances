import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useIdempotencyKey } from './idempotency';

describe('useIdempotencyKey', () => {
  it('stays stable across re-renders, so a retry is the same request', () => {
    const payload = { amount: { amount: '10.00', currency: 'USD' } };
    const { result, rerender } = renderHook(
      (props: { payload: unknown }) => useIdempotencyKey(props.payload),
      { initialProps: { payload } },
    );

    const first = result.current.key;
    rerender({ payload });
    rerender({ payload: { amount: { amount: '10.00', currency: 'USD' } } });

    expect(result.current.key).toBe(first);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('ignores property order — the same request is the same key', () => {
    const { result, rerender } = renderHook(
      (props: { payload: unknown }) => useIdempotencyKey(props.payload),
      {
        initialProps: {
          payload: { toAccountId: 'b', fromAccountId: 'a' } as unknown,
        },
      },
    );

    const first = result.current.key;
    rerender({ payload: { fromAccountId: 'a', toAccountId: 'b' } });

    expect(result.current.key).toBe(first);
  });

  it('mints a new key when the payload changes', () => {
    const { result, rerender } = renderHook(
      (props: { payload: unknown }) => useIdempotencyKey(props.payload),
      {
        initialProps: {
          payload: { amount: { amount: '10.00', currency: 'USD' } } as unknown,
        },
      },
    );

    const first = result.current.key;
    rerender({ payload: { amount: { amount: '10.01', currency: 'USD' } } });

    expect(result.current.key).not.toBe(first);
  });

  it('mints a new key on reset, which is what a successful submit does', () => {
    const payload = { reference: 'invoice-42' };
    const { result } = renderHook(() => useIdempotencyKey(payload));

    const first = result.current.key;
    act(() => {
      result.current.reset();
    });

    expect(result.current.key).not.toBe(first);
  });

  it('produces a key the API will accept: 8–200 characters', () => {
    const { result } = renderHook(() => useIdempotencyKey({ a: 1 }));

    expect(result.current.key.length).toBeGreaterThanOrEqual(8);
    expect(result.current.key.length).toBeLessThanOrEqual(200);
  });
});
