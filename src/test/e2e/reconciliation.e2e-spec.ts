import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import { SERGIO, seedLedger } from './helpers/seed';

describe('Reconciliation endpoint', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx?.app.close();
  });

  beforeEach(async () => {
    await truncateAll(ctx.dataSource);
    await seedLedger(ctx.app);
  });

  const get = (token: string) =>
    request(ctx.app.getHttpServer())
      .get('/v1/reconciliation')
      .set('Authorization', `Bearer ${token}`);

  it('refuses a customer token, which carries no audit scope', async () => {
    const response = await get(ctx.issueToken(SERGIO, ['ledger:write']));

    expect(response.status).toBe(403);
  });

  it('answers an operator token with the state of the whole book', async () => {
    const response = await get(ctx.issueToken('ops', ['ledger:audit']));

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'BALANCED',
      breakCount: 0,
    });
  });
});
