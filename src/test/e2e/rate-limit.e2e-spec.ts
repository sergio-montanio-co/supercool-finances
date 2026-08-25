import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import { MARIA, MARIA_USD, SERGIO, SERGIO_USD, seedLedger } from './helpers/seed';

// Low on purpose: a realistic ceiling would make this spec slow without making
// it any more convincing.
const LIMIT = 5;

describe('Rate limiting', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp({ rateLimit: { limit: LIMIT, ttlSeconds: 60 } });
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await truncateAll(ctx.dataSource);
    await seedLedger(ctx.app);
  });

  const readBalance = (accountId: string, token: string) =>
    request(ctx.app.getHttpServer())
      .get(`/v1/accounts/${accountId}/balance`)
      .set('Authorization', `Bearer ${token}`);

  it('refuses a caller that goes past the window limit', async () => {
    const token = ctx.issueToken(SERGIO);
    const statuses: number[] = [];

    for (let attempt = 0; attempt < LIMIT + 2; attempt += 1) {
      statuses.push((await readBalance(SERGIO_USD, token)).status);
    }

    // Both halves matter: the first asserts the spec knows the exact limit, the
    // second that the limiter keeps refusing rather than lapsing after one 429.
    expect(statuses.slice(0, LIMIT)).toEqual(Array(LIMIT).fill(200));
    expect(statuses.slice(LIMIT)).toEqual([429, 429]);
  });

  it('budgets per identity, so one caller cannot exhaust another', async () => {
    // Without per-subject tracking everyone behind one NAT would share a single
    // budget, and this would fail.
    const sergio = ctx.issueToken(SERGIO);
    for (let attempt = 0; attempt < LIMIT + 1; attempt += 1) {
      await readBalance(SERGIO_USD, sergio);
    }

    const maria = await readBalance(MARIA_USD, ctx.issueToken(MARIA));

    expect(maria.status).toBe(200);
  });
});
