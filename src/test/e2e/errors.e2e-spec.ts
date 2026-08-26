import { Logger } from '@nestjs/common';
import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import {
  MARIA_USD,
  SERGIO,
  SERGIO_USD,
  seedLedger,
} from './helpers/seed';

describe('Error responses', () => {
  let ctx: TestApp;
  let sergio: string;
  let operator: string;

  const server = () => ctx.app.getHttpServer();

  const deposit = (amount: string, key: string) =>
    request(server())
      .post(`/v1/accounts/${SERGIO_USD}/deposits`)
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', key)
      .send({ amount: { amount, currency: 'USD' } });

  const transfer = (amount: string, key: string) =>
    request(server())
      .post('/v1/transfers')
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', key)
      .send({
        fromAccountId: SERGIO_USD,
        toAccountId: MARIA_USD,
        amount: { amount, currency: 'USD' },
      });

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await truncateAll(ctx.dataSource);
    await seedLedger(ctx.app);
    sergio = ctx.issueToken(SERGIO);
    operator = ctx.issueToken('ops', ['ledger:reverse']);
  });

  it('reports insufficient funds with the available balance in the detail', async () => {
    await deposit('10.00', 'errors-funding');

    const response = await transfer('25.00', 'errors-overdraw');

    expect(response.status).toBe(422);
    expect(response.body.type).toBe('/errors/insufficient-funds');
    expect(response.body.detail).toContain('10.00');
    expect(response.body.detail).toContain('25.00');
  });

  it('reports a conflict when a key is reused with a different payload', async () => {
    await deposit('100.00', 'errors-funding');
    await transfer('10.00', 'errors-same-key');

    const response = await transfer('99.00', 'errors-same-key');

    expect(response.status).toBe(422);
    expect(response.body.type).toBe('/errors/idempotency-conflict');
  });

  it('refuses to reverse an entry twice', async () => {
    await deposit('100.00', 'errors-funding');
    const sent = await transfer('40.00', 'errors-to-reverse');

    const reverse = (key: string) =>
      request(server())
        .post('/v1/transfers/reversals')
        .set('Authorization', `Bearer ${operator}`)
        .set('Idempotency-Key', key)
        .send({ entryId: sent.body.entryId, reason: 'disputed' });

    await reverse('errors-reversal-a');
    const second = await reverse('errors-reversal-b');

    expect(second.status).toBe(409);
    expect(second.body.type).toBe('/errors/entry-already-reversed');
  });

  it('serves every failure as problem details with a trace id', async () => {
    const response = await transfer('999.00', 'errors-shape');

    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body).toMatchObject({
      type: expect.any(String),
      title: expect.any(String),
      status: 422,
      instance: '/v1/transfers',
      traceId: expect.any(String),
    });
    expect(response.body.traceId).toBe(response.headers['x-request-id']);
  });

  it('echoes an inbound request id so a trace survives across services', async () => {
    const response = await request(server())
      .get(`/v1/accounts/${SERGIO_USD}/balance`)
      .set('Authorization', `Bearer ${sergio}`)
      .set('x-request-id', 'trace-from-the-gateway');

    expect(response.headers['x-request-id']).toBe('trace-from-the-gateway');
  });

  it('tells the caller nothing beyond a trace id, and records the rest', async () => {
    // The filter logs 5xx with a full stack. Silenced and asserted rather than
    // left to print: a red block in a passing run teaches the reader to ignore
    // red blocks.
    const logged: unknown[][] = [];
    const spy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation((...args: unknown[]) => {
        logged.push(args);
      });

    try {
      // Corrupt a row the way something writing around the model would. The
      // currency column has no CHECK, so the value only fails on read.
      await ctx.dataSource.query(
        `UPDATE account_balances SET currency = 'XXX' WHERE account_id = $1`,
        [SERGIO_USD],
      );

      const response = await request(server())
        .get(`/v1/accounts/${SERGIO_USD}/balance`)
        .set('Authorization', `Bearer ${sergio}`);

      expect(response.status).toBe(500);
      expect(response.body.traceId).toEqual(expect.any(String));
      expect(response.body.detail).toBeUndefined();
      expect(JSON.stringify(response.body)).not.toMatch(/XXX|currency|stack/i);

      // What the client is denied, the operator gets: the same trace id, and
      // the cause.
      const record = JSON.stringify(logged);
      expect(record).toContain(response.body.traceId);
      expect(record).toContain('XXX');
    } finally {
      spy.mockRestore();
    }
  });
});
