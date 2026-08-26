import { Injectable, Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppConfigService } from '@/shared/config/app-config.service';
import { AppConfigModule } from '@/shared/config/config.module';

const VALID_ENV = {
  NODE_ENV: 'test',
  PORT: '4100',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/ledger',
  JWT_PRIVATE_KEY_PATH: './keys/jwt.private.pem',
  JWT_PUBLIC_KEY_PATH: './keys/jwt.public.pem',
  JWT_TTL_SECONDS: '1200',
  RATE_LIMIT_TTL: '30',
  RATE_LIMIT_MAX: '15',
  DEMO_MODE: 'true',
};

/** Proves the config reaches an ordinary feature provider via DI. */
@Injectable()
class ConsumerService {
  constructor(readonly config: AppConfigService) {}
}

@Module({ providers: [ConsumerService] })
class FeatureModule {}

describe('AppConfigModule', () => {
  const original = process.env;

  beforeEach(() => {
    // ConfigModule caches; a fresh env per test keeps them independent.
    process.env = { ...original, ...VALID_ENV };
  });

  afterEach(() => {
    process.env = original;
  });

  it('boots and exposes the grouped config', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot()],
    }).compile();

    const config = moduleRef.get(AppConfigService);

    expect(config.nodeEnv).toBe('test');
    expect(config.isProduction).toBe(false);
    expect(config.demoMode).toBe(true);
    expect(config.http).toEqual({ port: 4100 });
    expect(config.database).toEqual({ url: VALID_ENV.DATABASE_URL });
    expect(config.jwt.ttlSeconds).toBe(1200);
    expect(config.rateLimit).toEqual({ ttl: 30, max: 15 });

    await moduleRef.close();
  });

  it('is global — feature modules inject it without importing anything', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule.forRoot(), FeatureModule],
    }).compile();

    expect(moduleRef.get(ConsumerService).config.http.port).toBe(4100);

    await moduleRef.close();
  });

  it('refuses to compile when the environment is invalid', async () => {
    process.env = { ...original, ...VALID_ENV, PORT: 'not-a-port' };
    delete process.env.DATABASE_URL;

    await expect(
      Test.createTestingModule({
        imports: [AppConfigModule.forRoot()],
      }).compile(),
    ).rejects.toThrow(/PORT: must be a whole number/);
  });
});
