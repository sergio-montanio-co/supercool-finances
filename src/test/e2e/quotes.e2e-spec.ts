import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import { SERGIO, SERGIO_MXN, SERGIO_USD, seedLedger } from './helpers/seed';

const UNKNOWN_QUOTE = '00000000-0000-4000-8000-0000000000ff';

describe('FX quotes over HTTP', () => {
  let ctx: TestApp;
  let sergio: string;

  const server = () => ctx.app.getHttpServer();

  const requestQuote = (fromCurrency: string, toCurrency: string) =>
    request(server())
      .post('/v1/quotes')
      .set('Authorization', `Bearer ${sergio}`)
      .send({ fromCurrency, toCurrency });

  const fxTransfer = (quoteId: string, key: string, amount = '100.00') =>
    request(server())
      .post('/v1/transfers/fx')
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', key)
      .send({
        fromAccountId: SERGIO_USD,
        toAccountId: SERGIO_MXN,
        fromAmount: { amount, currency: 'USD' },
        quoteId,
        toCurrency: 'MXN',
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

    await request(server())
      .post(`/v1/accounts/${SERGIO_USD}/deposits`)
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', 'quotes-e2e-funding')
      .send({ amount: { amount: '500.00', currency: 'USD' } })
      .expect(201);
  });

  it('returns a live quote a client can count down from', async () => {
    const response = await requestQuote('USD', 'MXN');

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      fromCurrency: 'USD',
      toCurrency: 'MXN',
      rate: '17.05000000',
    });
    expect(response.body.expiresInSeconds).toBeGreaterThan(0);
    expect(Date.parse(response.body.expiresAt)).toBeGreaterThan(
      Date.parse(response.body.quotedAt),
    );
  });

  it('refuses to quote a currency against itself', async () => {
    const response = await requestQuote('USD', 'USD');

    expect(response.status).toBe(400);
    expect(response.body.type).toBe('/errors/same-currency-quote');
  });

  it('refuses a currency it does not support at the edge', async () => {
    const response = await requestQuote('USD', 'XXX');

    expect(response.status).toBe(400);
    expect(response.body.errors).toBeDefined();
  });

  it('requires a token', async () => {
    const response = await request(server())
      .post('/v1/quotes')
      .send({ fromCurrency: 'USD', toCurrency: 'MXN' });

    expect(response.status).toBe(401);
  });

  it('prices a transfer at the quoted rate and spends the quote', async () => {
    const quote = await requestQuote('USD', 'MXN').expect(201);

    const posted = await fxTransfer(quote.body.quoteId, 'quotes-e2e-1');

    expect(posted.status).toBe(201);
    expect(posted.body.rate).toBe(quote.body.rate);
    expect(posted.body.quoteId).toBe(quote.body.quoteId);
    expect(posted.body.received).toEqual({
      amount: '1705.00',
      currency: 'MXN',
    });

    const replay = await fxTransfer(quote.body.quoteId, 'quotes-e2e-2');

    expect(replay.status).toBe(409);
    expect(replay.body.type).toBe('/errors/quote-already-used');
  });

  it('answers 404 for a quote that was never issued', async () => {
    const response = await fxTransfer(UNKNOWN_QUOTE, 'quotes-e2e-unknown');

    expect(response.status).toBe(404);
    expect(response.body.type).toBe('/errors/quote-not-found');
  });

  it('answers 422 when the quote prices a different pair', async () => {
    const quote = await requestQuote('MXN', 'USD').expect(201);

    const response = await fxTransfer(quote.body.quoteId, 'quotes-e2e-pair');

    expect(response.status).toBe(422);
    expect(response.body.type).toBe('/errors/quote-currency-mismatch');
  });

  it('rejects a rate supplied by the caller instead of a quote', async () => {
    const response = await request(server())
      .post('/v1/transfers/fx')
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', 'quotes-e2e-raw-rate')
      .send({
        fromAccountId: SERGIO_USD,
        toAccountId: SERGIO_MXN,
        fromAmount: { amount: '100.00', currency: 'USD' },
        rate: '999.00000000',
        toCurrency: 'MXN',
      });

    expect(response.status).toBe(400);
  });
});
