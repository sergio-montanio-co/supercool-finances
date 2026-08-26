import {
  EnvValidationError,
  parseEnv,
  validateEnv,
} from '@/shared/config/env.validation';

const VALID = {
  NODE_ENV: 'test',
  PORT: '4000',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/ledger',
  JWT_PRIVATE_KEY_PATH: './keys/jwt.private.pem',
  JWT_PUBLIC_KEY_PATH: './keys/jwt.public.pem',
  JWT_TTL_SECONDS: '900',
  FX_QUOTE_TTL_SECONDS: '300',
  RATE_LIMIT_TTL: '60',
  RATE_LIMIT_MAX: '100',
  DEMO_MODE: 'false',
};

const catchError = (raw: Record<string, unknown>): EnvValidationError => {
  try {
    parseEnv(raw);
  } catch (error) {
    return error as EnvValidationError;
  }
  throw new Error('expected parseEnv to throw');
};

describe('parseEnv', () => {
  it('accepts a fully specified environment and coerces types', () => {
    const env = parseEnv(VALID);

    expect(env.PORT).toBe(4000);
    expect(env.JWT_TTL_SECONDS).toBe(900);
    expect(env.DEMO_MODE).toBe(false);
  });

  it('ignores unrelated variables from process.env', () => {
    expect(() =>
      parseEnv({ ...VALID, HOME: '/root', PATH: '/usr/bin' }),
    ).not.toThrow();
  });

  it('applies defaults for optional variables', () => {
    const env = parseEnv({
      DATABASE_URL: VALID.DATABASE_URL,
      JWT_PRIVATE_KEY_PATH: VALID.JWT_PRIVATE_KEY_PATH,
      JWT_PUBLIC_KEY_PATH: VALID.JWT_PUBLIC_KEY_PATH,
    });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3000,
      JWT_TTL_SECONDS: 900,
      FX_QUOTE_TTL_SECONDS: 300,
      RATE_LIMIT_TTL: 60,
      RATE_LIMIT_MAX: 100,
      DEMO_MODE: false,
    });
  });

  it.each([
    ['true', true],
    ['TRUE', true],
    ['1', true],
    ['yes', true],
    ['false', false],
    ['0', false],
    ['off', false],
  ])('parses DEMO_MODE=%s as %s', (input, expected) => {
    expect(parseEnv({ ...VALID, DEMO_MODE: input }).DEMO_MODE).toBe(expected);
  });

  it('reports every problem in one error rather than the first', () => {
    const error = catchError({
      NODE_ENV: 'staging',
      PORT: 'abc',
      DATABASE_URL: 'mysql://localhost/ledger',
      JWT_TTL_SECONDS: '5',
      DEMO_MODE: 'maybe',
    });

    const reported = error.issues.map((issue) => issue.path.join('.'));
    expect(reported).toEqual(
      expect.arrayContaining([
        'NODE_ENV',
        'PORT',
        'DATABASE_URL',
        'JWT_TTL_SECONDS',
        'DEMO_MODE',
        'JWT_PRIVATE_KEY_PATH',
        'JWT_PUBLIC_KEY_PATH',
      ]),
    );
  });

  it('distinguishes missing variables from invalid ones', () => {
    const error = catchError({
      ...VALID,
      DATABASE_URL: undefined,
      PORT: 'abc',
    });

    expect(error.message).toContain('DATABASE_URL: not set');
    expect(error.message).toContain(
      'PORT: must be a whole number (received: "abc")',
    );
  });

  it('treats an empty value as unset', () => {
    const error = catchError({ ...VALID, JWT_PRIVATE_KEY_PATH: '   ' });

    expect(error.message).toContain('JWT_PRIVATE_KEY_PATH: not set');
  });

  it('never echoes secret values back in the message', () => {
    const error = catchError({
      ...VALID,
      DATABASE_URL: 'mysql://user:hunter2@db/ledger',
    });

    expect(error.message).toContain('DATABASE_URL:');
    expect(error.message).toContain('<redacted>');
    expect(error.message).not.toContain('hunter2');
  });

  it('rejects a port outside the valid TCP range', () => {
    expect(catchError({ ...VALID, PORT: '70000' }).message).toContain(
      'must be at most 65535',
    );
  });

  it('rejects demo mode in production', () => {
    expect(
      catchError({ ...VALID, NODE_ENV: 'production', DEMO_MODE: 'true' })
        .message,
    ).toContain('DEMO_MODE: must be false when NODE_ENV=production');
  });

  it('rejects a public key path identical to the private one', () => {
    expect(
      catchError({ ...VALID, JWT_PUBLIC_KEY_PATH: VALID.JWT_PRIVATE_KEY_PATH })
        .message,
    ).toContain('must differ from JWT_PRIVATE_KEY_PATH');
  });
});

describe('validateEnv', () => {
  it('produces the grouped AppConfig consumed by ConfigService', () => {
    expect(
      validateEnv({ ...VALID, NODE_ENV: 'production', DEMO_MODE: 'false' }),
    ).toEqual({
      nodeEnv: 'production',
      isProduction: true,
      demoMode: false,
      http: { port: 4000 },
      database: { url: VALID.DATABASE_URL },
      jwt: {
        privateKeyPath: './keys/jwt.private.pem',
        publicKeyPath: './keys/jwt.public.pem',
        ttlSeconds: 900,
      },
      fx: { quoteTtlSeconds: 300 },
      rateLimit: { ttl: 60, max: 100 },
    });
  });
});
