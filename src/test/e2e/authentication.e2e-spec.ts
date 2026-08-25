import { JwtService } from '@nestjs/jwt';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import request from 'supertest';

import { AppConfigService } from '@/shared/config';

import { truncateAll } from '../integration/helpers/database';
import { TestApp, createTestApp } from './helpers/app';
import { SERGIO, SERGIO_USD, seedLedger } from './helpers/seed';

describe('Authentication', () => {
  let ctx: TestApp;
  let privateKey: string;

  const balanceUrl = `/v1/accounts/${SERGIO_USD}/balance`;

  beforeAll(async () => {
    ctx = await createTestApp();
    privateKey = readFileSync(
      ctx.app.get(AppConfigService).jwt.privateKeyPath,
      'utf8',
    );
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await truncateAll(ctx.dataSource);
    await seedLedger(ctx.app);
  });

  it('refuses a request with no Authorization header', async () => {
    const response = await request(ctx.app.getHttpServer()).get(balanceUrl);

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
  });

  it('refuses a bearer token signed with a different key', async () => {
    const { privateKey: foreignKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const forged = new JwtService().sign(
      { sub: SERGIO, scope: ['ledger:write'] },
      {
        algorithm: 'RS256',
        privateKey: foreignKey,
        expiresIn: 900,
        issuer: 'supercool-ledger',
        audience: 'supercool-ledger',
      },
    );

    const response = await request(ctx.app.getHttpServer())
      .get(balanceUrl)
      .set('Authorization', `Bearer ${forged}`);

    expect(response.status).toBe(401);
    // The reason a token failed is not the caller's business.
    expect(JSON.stringify(response.body)).not.toMatch(/signature|key/i);
  });

  it('refuses an expired token even though it is correctly signed', async () => {
    const expired = new JwtService().sign(
      { sub: SERGIO, scope: ['ledger:write'] },
      {
        algorithm: 'RS256',
        privateKey,
        expiresIn: '-10s',
        issuer: 'supercool-ledger',
        audience: 'supercool-ledger',
      },
    );

    const response = await request(ctx.app.getHttpServer())
      .get(balanceUrl)
      .set('Authorization', `Bearer ${expired}`);

    expect(response.status).toBe(401);
  });

  it('accepts a valid token', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get(balanceUrl)
      .set('Authorization', `Bearer ${ctx.issueToken(SERGIO)}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      accountId: SERGIO_USD,
      balance: '0.00',
      currency: 'USD',
    });
  });
});
