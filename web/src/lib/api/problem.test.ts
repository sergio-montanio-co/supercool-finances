import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { problemResponse } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

import { apiFetch } from './client';
import { ProblemError } from './problem';

describe('ProblemError', () => {
  it('carries every field of an application/problem+json body', async () => {
    server.use(
      http.get('*/v1/accounts/x/balance', () =>
        problemResponse(404, {
          type: '/errors/unknown-account',
          title: 'Unknown account',
          detail: 'customer:x:USD has no balance on file',
          instance: '/v1/accounts/x/balance',
          traceId: 'trace-abc-123',
        }),
      ),
    );

    const error = await apiFetch('/accounts/x/balance').catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(ProblemError);
    const problem = error as ProblemError;
    expect(problem.status).toBe(404);
    expect(problem.type).toBe('/errors/unknown-account');
    expect(problem.title).toBe('Unknown account');
    expect(problem.detail).toBe('customer:x:USD has no balance on file');
    expect(problem.instance).toBe('/v1/accounts/x/balance');
    expect(problem.traceId).toBe('trace-abc-123');
    expect(problem.message).toBe('customer:x:USD has no balance on file');
    expect(problem.hasFieldErrors).toBe(false);
  });

  it('keeps the field errors from a 400 so a form can show them', async () => {
    server.use(
      http.post('*/v1/transfers', () =>
        problemResponse(400, {
          type: '/errors/400',
          title: 'BadRequest',
          instance: '/v1/transfers',
          traceId: 'trace-400',
          errors: { body: ['amount must be a positive decimal string'] },
        }),
      ),
    );

    const error = (await apiFetch('/transfers', {
      method: 'POST',
      body: {},
      idempotencyKey: 'key-that-is-long-enough',
    }).catch((caught: unknown) => caught)) as ProblemError;

    expect(error.status).toBe(400);
    expect(error.hasFieldErrors).toBe(true);
    expect(error.errors).toEqual({
      body: ['amount must be a positive decimal string'],
    });
  });

  it('falls back to the status when the body is not problem+json', async () => {
    server.use(
      http.get('*/v1/reconciliation', () =>
        HttpResponse.text('gateway exploded', {
          status: 502,
          statusText: 'Bad Gateway',
        }),
      ),
    );

    const error = (await apiFetch('/reconciliation').catch(
      (caught: unknown) => caught,
    )) as ProblemError;

    expect(error).toBeInstanceOf(ProblemError);
    expect(error.status).toBe(502);
    expect(error.title).toBe('Bad Gateway');
    expect(error.detail).toBe('gateway exploded');
    expect(error.traceId).toBeUndefined();
  });

  it('trusts the response status over a body that disagrees', async () => {
    server.use(
      http.get('*/v1/reconciliation', () =>
        HttpResponse.json(
          { status: 200, title: 'Conflict', traceId: 't' },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    const error = (await apiFetch('/reconciliation').catch(
      (caught: unknown) => caught,
    )) as ProblemError;

    expect(error.status).toBe(409);
  });
});
