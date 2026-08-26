import request from 'supertest';

import { truncateAll } from '../integration/helpers/database';
import type { TestApp } from './helpers/app';
import { MARIA_USD, SERGIO, SERGIO_USD, seedLedger } from './helpers/seed';

// `app.module.ts` reads DEMO_MODE the moment it is evaluated, so the flag has
// to be set before the module is loaded. That is why `helpers/app` is imported
// dynamically inside `beforeAll` rather than at the top of the file: a static
// import is hoisted above this assignment.
//
// The demo-mode-off case cannot live in this file for the same reason — the
// flag is frozen once the module graph exists. It has its own spec, which Jest
// runs in its own module registry: demo-tamper-disabled.e2e-spec.ts.
const DEMO_MODE_BEFORE = process.env.DEMO_MODE;
process.env.DEMO_MODE = 'true';

// `require` rather than `import()`: the suite compiles to CommonJS, where a
// native dynamic import needs --experimental-vm-modules. What matters is only
// that the module is loaded here, after the flag above, rather than hoisted.
const loadHelper = (): typeof import('./helpers/app') =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('./helpers/app') as typeof import('./helpers/app');

describe('Demo tamper endpoint', () => {
  let ctx: TestApp;
  let auditor: string;
  let sergio: string;

  const server = () => ctx.app.getHttpServer();

  const tamper = (token: string, body: object) =>
    request(server())
      .post('/v1/demo/tamper')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const reconcile = () =>
    request(server())
      .get('/v1/reconciliation')
      .set('Authorization', `Bearer ${auditor}`);

  const deposit = (amount: string, key: string) =>
    request(server())
      .post(`/v1/accounts/${SERGIO_USD}/deposits`)
      .set('Authorization', `Bearer ${sergio}`)
      .set('Idempotency-Key', key)
      .send({ amount: { amount, currency: 'USD' } });

  beforeAll(async () => {
    ctx = await loadHelper().createTestApp();
  });

  afterAll(async () => {
    await ctx?.app.close();
    // Jest runs every spec file in one process, so the flag is put back rather
    // than left for whichever file loads next.
    process.env.DEMO_MODE = DEMO_MODE_BEFORE;
  });

  beforeEach(async () => {
    await truncateAll(ctx.dataSource);
    await seedLedger(ctx.app);
    auditor = ctx.issueToken('ops', ['ledger:audit']);
    sergio = ctx.issueToken(SERGIO);
  });

  it('refuses a customer token, which carries no audit scope', async () => {
    const response = await tamper(sergio, {
      kind: 'EDIT_BALANCE',
      target: SERGIO_USD,
    });

    expect(response.status).toBe(403);
  });

  it('answers 404 for a target that does not exist, not 500', async () => {
    const response = await tamper(auditor, {
      kind: 'EDIT_BALANCE',
      target: 'customer:nobody:USD',
    });

    expect(response.status).toBe(404);
  });

  it('answers 404 for an entry id that is not even a uuid', async () => {
    const response = await tamper(auditor, {
      kind: 'DELETE_ENTRY',
      target: 'not-a-uuid',
    });

    expect(response.status).toBe(404);
  });

  it('rejects an unknown kind', async () => {
    const response = await tamper(auditor, {
      kind: 'BURN_IT_DOWN',
      target: SERGIO_USD,
    });

    expect(response.status).toBe(400);
  });

  // The whole reason the endpoint exists: an edit no application code path can
  // make, and a report that names it.
  it('EDIT_BALANCE is caught by reconciliation as one balance discrepancy', async () => {
    const before = await reconcile();
    expect(before.body).toMatchObject({ status: 'BALANCED', breakCount: 0 });

    const broken = await tamper(auditor, {
      kind: 'EDIT_BALANCE',
      target: SERGIO_USD,
    });

    expect(broken.status).toBe(200);
    expect(broken.body).toMatchObject({
      kind: 'EDIT_BALANCE',
      target: SERGIO_USD,
    });
    expect(broken.body.note).toEqual(expect.any(String));

    const after = await reconcile();

    expect(after.status).toBe(200);
    expect(after.body.status).toBe('BREAKS_FOUND');
    expect(after.body.balanceDiscrepancies).toHaveLength(1);
    expect(after.body.balanceDiscrepancies[0]).toMatchObject({
      accountId: SERGIO_USD,
      currency: 'USD',
      materialised: '50.00',
      recomputed: '0.00',
      difference: '50.00',
    });
    // Nothing in the journal moved, so the chain is still intact — which is
    // exactly why a ledger needs more than one check.
    expect(after.body.chain.breaks).toHaveLength(0);
    expect(after.body.breakCount).toBe(1);
  });

  it('EDIT_POSTING is caught even though postings are append-only', async () => {
    const funded = await deposit('100.00', 'demo-tamper-posting');
    expect(funded.status).toBe(201);

    const entryId: string = funded.body.entryId;

    const broken = await tamper(auditor, {
      kind: 'EDIT_POSTING',
      target: entryId,
    });

    expect(broken.status).toBe(200);

    const after = await reconcile();

    expect(after.body.status).toBe('BREAKS_FOUND');
    // One edit, three checks: the entry stops balancing, stops hashing to its
    // stored hash, and stops agreeing with the account balance.
    expect(after.body.chain.breaks[0]).toMatchObject({
      reason: 'CONTENT_ALTERED',
    });
    expect(after.body.balanceDiscrepancies).toHaveLength(1);
    expect(after.body.trialBalance[0].balanced).toBe(false);
  });

  it('DELETE_ENTRY leaves the chain pointing at a predecessor that is gone', async () => {
    await deposit('100.00', 'demo-tamper-delete-1');
    const second = await deposit('200.00', 'demo-tamper-delete-2');
    await deposit('300.00', 'demo-tamper-delete-3');

    const broken = await tamper(auditor, {
      kind: 'DELETE_ENTRY',
      target: second.body.entryId,
    });

    expect(broken.status).toBe(200);

    const after = await reconcile();

    expect(after.body.status).toBe('BREAKS_FOUND');
    expect(after.body.chain.breaks[0]).toMatchObject({ reason: 'LINK_BROKEN' });
    expect(after.body.counts.entries).toBe(2);
  });

  it('leaves the append-only triggers back on afterwards', async () => {
    const funded = await deposit('100.00', 'demo-tamper-triggers');

    await tamper(auditor, {
      kind: 'EDIT_POSTING',
      target: funded.body.entryId,
    });

    await expect(
      ctx.dataSource.query(`UPDATE postings SET amount_minor = 1`),
    ).rejects.toThrow(/append-only/);
  });

  it('requires a target', async () => {
    const response = await tamper(auditor, { kind: 'EDIT_BALANCE' });

    expect(response.status).toBe(400);
  });

  it('does not touch accounts it was not pointed at', async () => {
    await tamper(auditor, { kind: 'EDIT_BALANCE', target: SERGIO_USD });

    const after = await reconcile();

    expect(
      after.body.balanceDiscrepancies.map(
        (item: { accountId: string }) => item.accountId,
      ),
    ).not.toContain(MARIA_USD);
  });
});
