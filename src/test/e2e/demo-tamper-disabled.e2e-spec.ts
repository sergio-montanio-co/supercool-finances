import request from 'supertest';

import type { TestApp } from './helpers/app';
import { SERGIO_USD } from './helpers/seed';

// The point of this file. `app.module.ts` reads DEMO_MODE the moment it is
// evaluated and the module graph is fixed from then on, so the demo-mode-off
// case needs its own module registry — which is exactly what Jest gives every
// test file. The flag is set here, and `helpers/app` (which pulls in
// `app.module.ts`) is imported dynamically below so it is loaded afterwards
// rather than hoisted above this line.
const DEMO_MODE_BEFORE = process.env.DEMO_MODE;
process.env.DEMO_MODE = 'false';

// `require` rather than `import()`: the suite compiles to CommonJS, where a
// native dynamic import needs --experimental-vm-modules. What matters is only
// that the module is loaded here, after the flag above, rather than hoisted.
const loadHelper = (): typeof import('./helpers/app') =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('./helpers/app') as typeof import('./helpers/app');

describe('Demo tamper endpoint with demo mode off', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await loadHelper().createTestApp();
  });

  afterAll(async () => {
    await ctx?.app.close();
    // Jest runs every spec file in one process, so the flag is put back rather
    // than left for whichever file loads next.
    process.env.DEMO_MODE = DEMO_MODE_BEFORE;
  });

  // A token that would be accepted if the route existed, so the 404 is about
  // the route being absent rather than about the caller being refused.
  it('does not have the route at all', async () => {
    const response = await request(ctx.app.getHttpServer())
      .post('/v1/demo/tamper')
      .set('Authorization', `Bearer ${ctx.issueToken('ops', ['ledger:audit'])}`)
      .send({ kind: 'EDIT_BALANCE', target: SERGIO_USD });

    expect(response.status).toBe(404);
  });

  it('leaves the rest of the ledger routes mounted', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get('/v1/reconciliation')
      .set(
        'Authorization',
        `Bearer ${ctx.issueToken('ops', ['ledger:audit'])}`,
      );

    expect(response.status).toBe(200);
  });
});
