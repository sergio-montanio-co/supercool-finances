import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import { MARIA_USD, SERGIO, SERGIO_USD, seedLedger } from './helpers/seed';

describe('Request validation', () => {
  let ctx: TestApp;
  let sergio: string;

  const post = () =>
    request(ctx.app.getHttpServer())
      .post('/v1/transfers')
      .set('Authorization', `Bearer ${sergio}`);

  const validBody = {
    fromAccountId: SERGIO_USD,
    toAccountId: MARIA_USD,
    amount: { amount: '10.00', currency: 'USD' },
  };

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
  });

  it('requires an Idempotency-Key header', async () => {
    const response = await post().send(validBody);

    expect(response.status).toBe(400);
    expect(response.body.detail).toMatch(/idempotency-key/i);
  });

  it('refuses an amount sent as a JSON number', async () => {
    // By the time a number reaches the handler it has already been through a
    // float, so the string form is the contract rather than a preference.
    const response = await post()
      .set('Idempotency-Key', 'validation-number-amount')
      .send({ ...validBody, amount: { amount: 10.0, currency: 'USD' } });

    expect(response.status).toBe(400);
  });

  it('rejects an unknown property instead of quietly dropping it', async () => {
    const response = await post()
      .set('Idempotency-Key', 'validation-unknown-prop')
      .send({ ...validBody, sneakyOverride: true });

    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toMatch(/sneakyOverride/);
  });

  it('rejects a currency the ledger does not support', async () => {
    const response = await post()
      .set('Idempotency-Key', 'validation-bad-currency')
      .send({ ...validBody, amount: { amount: '10.00', currency: 'XXX' } });

    expect(response.status).toBe(400);
  });

  it('rejects an account id with an unexpected shape', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get('/v1/accounts/..%2Fetc%2Fpasswd/balance')
      .set('Authorization', `Bearer ${sergio}`);

    expect([400, 403, 404]).toContain(response.status);
    expect(response.status).not.toBe(200);
  });
});
