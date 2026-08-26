import { z } from 'zod';

import type { AppConfig } from './app-config.interface';
import { envSchema, SECRET_ENV_KEYS, type Env } from './env.schema';

// Validation runs while AppModule is resolved, so throwing here aborts
// NestFactory.create(): the process exits before binding a listener instead of
// failing on the first request that needs the bad value.
export class EnvValidationError extends Error {
  readonly issues: readonly z.core.$ZodIssue[];

  constructor(message: string, issues: readonly z.core.$ZodIssue[]) {
    super(message);
    this.name = 'EnvValidationError';
    // Non-enumerable so a logger dumping error properties prints the message,
    // not a raw Zod issue array.
    Object.defineProperty(this, 'issues', { value: issues, enumerable: false });
  }
}

// Strips empty values so `PORT=` reads as "not set" rather than "not a number".
const compact = (raw: Record<string, unknown>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value.trim() === '') continue;
    if (value === undefined || value === null) continue;
    out[key] = value;
  }
  return out;
};

const describeIssue = (
  issue: z.core.$ZodIssue,
  raw: Record<string, unknown>,
): string => {
  const name = issue.path.join('.') || '(root)';

  if (!Object.hasOwn(raw, name)) {
    return `  - ${name}: not set — ${issue.message}`;
  }
  if (SECRET_ENV_KEYS.has(name)) {
    return `  - ${name}: ${issue.message} (received: <redacted>)`;
  }
  return `  - ${name}: ${issue.message} (received: ${JSON.stringify(String(raw[name]))})`;
};

const formatIssues = (
  issues: readonly z.core.$ZodIssue[],
  raw: Record<string, unknown>,
): string => {
  const lines = issues.map((issue) => describeIssue(issue, raw));
  const count = issues.length;
  return [
    `Invalid environment configuration — ${count} problem${count === 1 ? '' : 's'} found:`,
    ...lines,
    '',
    'Fix the variables above (see .env.example) and start the app again.',
  ].join('\n');
};

// Reports every problem at once: fixing one variable per restart is miserable.
export function parseEnv(raw: Record<string, unknown>): Env {
  const input = compact(raw);
  const result = envSchema.safeParse(input);

  if (!result.success) {
    throw new EnvValidationError(
      formatIssues(result.error.issues, input),
      result.error.issues,
    );
  }

  return result.data;
}

// Flat env vars in, grouped config out. Nothing else reads process.env.
function toAppConfig(env: Env): AppConfig {
  return {
    nodeEnv: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    demoMode: env.DEMO_MODE,
    http: { port: env.PORT },
    database: { url: env.DATABASE_URL },
    jwt: {
      privateKeyPath: env.JWT_PRIVATE_KEY_PATH,
      publicKeyPath: env.JWT_PUBLIC_KEY_PATH,
      ttlSeconds: env.JWT_TTL_SECONDS,
    },
    fx: { quoteTtlSeconds: env.FX_QUOTE_TTL_SECONDS },
    rateLimit: { ttl: env.RATE_LIMIT_TTL, max: env.RATE_LIMIT_MAX },
  };
}

export function validateEnv(raw: Record<string, unknown>): AppConfig {
  return toAppConfig(parseEnv(raw));
}
