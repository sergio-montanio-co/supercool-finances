import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import {
  MARIA_USD,
  SERGIO,
  SERGIO_USD,
  seedLedger,
} from './helpers/seed';

describe('Authorization', () => {
  let ctx: TestApp;
  let sergio: string;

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

  it('refuses a transfer out of an account the caller does not own', async () => {
    const response = await request(ctx.app.getHttpServer())
      .post('/v1/transfers')
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', 'authz-transfer-1')
      .send({
        fromAccountId: MARIA_USD,
        toAccountId: SERGIO_USD,
        amount: { amount: '10.00', currency: 'USD' },
      });

    expect(response.status).toBe(403);
  });

  it('refuses to read a balance the caller does not own', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get(`/v1/accounts/${MARIA_USD}/balance`)
      .set('Authorization', `Bearer ${sergio}`);

    expect(response.status).toBe(403);
  });

  it('refuses a customer token on reversals, whoever owns the entry', async () => {
    // The gap this closes: a reversal names an entry, not an account, so the
    // ownership guard had nothing to check and let any caller through.
    const response = await request(ctx.app.getHttpServer())
      .post('/v1/transfers/reversals')
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', 'authz-reversal-1')
      .send({
        entryId: 'a2f0e9f6-0000-4000-8000-000000000001',
        reason: 'not mine to reverse',
      });

    // 403 before the entry is even looked up: authorization does not depend on
    // whether the target exists.
    expect(response.status).toBe(403);
  });

  it('answers 403 rather than 404 for an account that does not exist', async () => {
    // Telling a caller which accounts exist is itself a disclosure, so a
    // missing account and someone else's account are indistinguishable.
    const missing = await request(ctx.app.getHttpServer())
      .get('/v1/accounts/customer:nobody:USD/balance')
      .set('Authorization', `Bearer ${sergio}`);

    const foreign = await request(ctx.app.getHttpServer())
      .get(`/v1/accounts/${MARIA_USD}/balance`)
      .set('Authorization', `Bearer ${sergio}`);

    expect(missing.status).toBe(403);
    expect(missing.body.detail).toBe(foreign.body.detail);
  });
});
