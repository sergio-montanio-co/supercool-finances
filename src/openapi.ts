import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { ValidationPipe, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { AppModule } from './app.module';
import { DATA_SOURCE } from './modules/ledger/ledger.tokens';
import { loadAppConfig } from './shared/config/env.loader';
import { EnvValidationError } from './shared/config/env.validation';
import { buildOpenApiDocument } from './shared/http/openapi';

const OUTPUT = join(process.cwd(), 'docs', 'openapi.json');

/**
 * Emits `docs/openapi.json` from the real application.
 *
 * The document is read off the assembled Nest container rather than written by
 * hand, so it cannot describe a route that does not exist. `DATA_SOURCE` is
 * overridden with a stub because generating a schema is a build step: it must
 * not need a database to be up, and it never issues a query.
 *
 * The app is created but never listened on — the process builds the document
 * and exits.
 */
async function main(): Promise<void> {
  loadAppConfig();

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATA_SOURCE)
    .useValue({})
    .compile();

  const app = moduleRef.createNestApplication();

  // Mirrors main.ts: without versioning the paths would render as `/transfers`
  // rather than `/v1/transfers`, and the document would be wrong.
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

  const document = buildOpenApiDocument(app);

  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  await app.close();

  const routes = Object.values(document.paths).reduce(
    (total, item) => total + Object.keys(item ?? {}).length,
    0,
  );
  console.log(
    `Wrote ${OUTPUT} — ${Object.keys(document.paths).length} paths, ${routes} operations`,
  );
}

main().catch((error: unknown) => {
  if (error instanceof EnvValidationError) {
    console.error(`\n${error.message}\n`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
