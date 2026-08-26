import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { OpenAPIObject } from '@nestjs/swagger';

/** Where the Swagger UI is mounted. Non-production only. */
export const OPENAPI_UI_PATH = 'docs';

/**
 * `nest build` mirrors `src/` into `dist/`, so three levels up is the repo
 * root whether this file is running from `src/shared/http` or
 * `dist/shared/http`. Read rather than imported: enabling `resolveJsonModule`
 * for a single string would pull `package.json` under the compiler's rootDir
 * and shift the whole build output down a directory.
 */
const packageVersion = (): string => {
  const manifest = readFileSync(
    join(__dirname, '..', '..', '..', 'package.json'),
    'utf8',
  );
  return (JSON.parse(manifest) as { version: string }).version;
};

const DESCRIPTION = [
  'A double-entry ledger. Every write produces a balanced journal entry, and',
  'the journal is append-only: nothing is ever edited or deleted, only',
  'compensated by a reversing entry.',
  '',
  '**Every monetary value in this API is a decimal string, never a JSON',
  'number.** A JSON number is an IEEE-754 float, and a float cannot represent',
  '`0.10` exactly. Amounts, exchange rates and balances are therefore sent and',
  'returned as strings — `"100.00"`, `"17.00000000"`, `"-1700.00"` — and',
  'parsed into integer minor units internally.',
  '',
  'Every write requires an `Idempotency-Key` header. Repeating a request with',
  'the same key returns the original result with `replayed: true` instead of',
  'moving money a second time.',
  '',
  'Failures are [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem',
  'details, served as `application/problem+json`.',
].join('\n');

/**
 * Built in one place so the document served at `/docs` and the one committed
 * to `docs/openapi.json` cannot drift apart.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('SuperCool Ledger')
    .setDescription(DESCRIPTION)
    .setVersion(packageVersion())
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'access-token',
    )
    .build();

  return SwaggerModule.createDocument(app, config);
}
