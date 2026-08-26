import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import { getOptionsToken, seconds } from '@nestjs/throttler';
import { DataSource } from 'typeorm';

import { AppModule } from '@/app.module';
import { TokenService } from '@/modules/iam/token.service';
import { DATA_SOURCE } from '@/modules/ledger/ledger.tokens';

import { createTestDataSource } from '../../integration/helpers/database';

export interface TestAppOptions {
  /**
   * Overrides the configured throttler window. Passed here rather than through
   * the environment because `AppModule` reads its configuration the moment it
   * is imported, and a static import is hoisted above anything a spec assigns
   * to `process.env`.
   */
  rateLimit?: { limit: number; ttlSeconds: number };
}

export interface TestApp {
  /** Booted Nest application. Pass `app.getHttpServer()` to supertest. */
  app: INestApplication;
  /** The pool the application itself is using — the place to truncate between tests. */
  dataSource: DataSource;
  /** Mints a valid access token for `subject`, bypassing the demo-mode auth route. */
  issueToken(subject: string, scope?: string[]): string;
}

/**
 * Boots the real application — every module, guard, filter and middleware that
 * `main.ts` wires — against the dedicated test database.
 *
 * The only substitution is the connection: `DATA_SOURCE` is overridden so an
 * e2e run can never reach the development database, no matter what `.env` says.
 * Everything else is production wiring, which is the point: an e2e spec that
 * passes here proves the assembled app works, not that the mocks agree.
 *
 * Teardown is a single `await app.close()` — the pool is destroyed with it.
 *
 * ```ts
 * let ctx: TestApp;
 * beforeAll(async () => { ctx = await createTestApp(); });
 * afterAll(async () => { await ctx.app.close(); });
 * beforeEach(async () => { await truncateAll(ctx.dataSource); });
 * ```
 */
export async function createTestApp(
  options: TestAppOptions = {},
): Promise<TestApp> {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATA_SOURCE)
    .useFactory({
      // Ten connections: enough for supertest to overlap requests, low enough
      // that a leaked connection shows up as a timeout rather than as nothing.
      factory: () => createTestDataSource({ maxConnections: 10 }),
    });

  if (options.rateLimit) {
    builder.overrideProvider(getOptionsToken()).useValue([
      {
        ttl: seconds(options.rateLimit.ttlSeconds),
        limit: options.rateLimit.limit,
      },
    ]);
  }

  const moduleRef = await builder.compile();

  // `abortOnError: false` turns a DI failure into a rejected promise Jest can
  // report, instead of a bare process exit that kills the whole run.
  const app = moduleRef.createNestApplication({ abortOnError: false });

  // Kept byte-for-byte in step with main.ts: a spec asserting on headers,
  // status codes or route versions must be asserting on what production does.
  // The problem+json filter is not applied here because it is an APP_FILTER in
  // AppModule, so it is already part of the module under test.
  app.use(helmet());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  await app.init();

  const dataSource = app.get<DataSource>(DATA_SOURCE);
  const tokens = app.get(TokenService);

  // The hand-rolled DATA_SOURCE provider has no lifecycle hook of its own, so
  // `app.close()` would otherwise leave the pool open and Jest hanging. Nest
  // looks for this method on provider instances at shutdown time.
  Object.assign(dataSource, { onModuleDestroy: () => dataSource.destroy() });

  return {
    app,
    dataSource,
    // Same claims the demo `POST /v1/auth/tokens` route issues, but minted
    // directly: e2e specs should not need DEMO_MODE on to authenticate.
    issueToken: (subject: string, scope: string[] = ['ledger:write']) =>
      tokens.sign({ sub: subject, scope }),
  };
}
