import { z } from 'zod';

/**
 * Zod schema for the process environment.
 *
 * Every variable the application needs is declared here exactly once. Values
 * arrive as strings (or `undefined`), so each field parses/coerces explicitly
 * instead of relying on implicit coercion — that keeps the failure messages
 * specific ("must be an integer") rather than generic ("expected number").
 */

/** Env vars whose values must never be echoed back in an error message. */
export const SECRET_ENV_KEYS: ReadonlySet<string> = new Set(['DATABASE_URL']);

const integerEnv = (options: {
  default?: number;
  min?: number;
  max?: number;
}) => {
  const base = z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value), {
      message: 'must be a whole number',
    })
    .transform((value) => Number(value));

  let output = z.number().int();
  if (options.min !== undefined) {
    output = output.min(options.min, {
      message: `must be at least ${options.min}`,
    });
  }
  if (options.max !== undefined) {
    output = output.max(options.max, {
      message: `must be at most ${options.max}`,
    });
  }

  const piped = base.pipe(output);
  return options.default === undefined
    ? piped
    : piped.prefault(String(options.default));
};

const TRUTHY = new Set(['true', '1', 'yes', 'on']);
const FALSY = new Set(['false', '0', 'no', 'off']);

const booleanEnv = (defaultValue: boolean) =>
  z
    .string()
    .trim()
    .transform((value) => value.toLowerCase())
    .refine((value) => TRUTHY.has(value) || FALSY.has(value), {
      message:
        'must be a boolean (one of: true, false, 1, 0, yes, no, on, off)',
    })
    .transform((value) => TRUTHY.has(value))
    .prefault(String(defaultValue));

const requiredPath = (label: string) =>
  z
    .string({ error: `is required (path to the ${label})` })
    .trim()
    .min(1, { message: `is required (path to the ${label})` });

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'], {
        error: 'must be one of: development, test, production',
      })
      .prefault('development'),

    PORT: integerEnv({ default: 3000, min: 1, max: 65535 }),

    DATABASE_URL: z
      .string({ error: 'is required (PostgreSQL connection string)' })
      .trim()
      .min(1, { message: 'is required (PostgreSQL connection string)' })
      .refine((value) => /^postgres(ql)?:\/\/.+/.test(value), {
        message:
          'must be a PostgreSQL connection string (postgresql://user:pass@host:port/db)',
      }),

    JWT_PRIVATE_KEY_PATH: requiredPath('PEM private signing key'),
    JWT_PUBLIC_KEY_PATH: requiredPath('PEM public verification key'),

    // 15 minutes by default; capped at 24h so a typo cannot mint a year-long token.
    JWT_TTL_SECONDS: integerEnv({ default: 900, min: 60, max: 86_400 }),

    RATE_LIMIT_TTL: integerEnv({ default: 60, min: 1 }),
    RATE_LIMIT_MAX: integerEnv({ default: 100, min: 1 }),

    DEMO_MODE: booleanEnv(false),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.DEMO_MODE) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEMO_MODE'],
        message: 'must be false when NODE_ENV=production',
      });
    }
    if (env.JWT_PRIVATE_KEY_PATH === env.JWT_PUBLIC_KEY_PATH) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_PUBLIC_KEY_PATH'],
        message: 'must differ from JWT_PRIVATE_KEY_PATH',
      });
    }
  });

/** The parsed, fully-typed environment. */
export type Env = z.infer<typeof envSchema>;
