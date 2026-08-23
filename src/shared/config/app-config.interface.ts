/**
 * Typed, validated application configuration.
 *
 * This is the only shape the rest of the app should read configuration from —
 * nothing outside `src/shared/config` should touch `process.env` directly.
 */

export type NodeEnv = 'development' | 'test' | 'production';

export interface HttpConfig {
  /** TCP port the HTTP server binds to. */
  readonly port: number;
}

export interface DatabaseConfig {
  /** Full PostgreSQL connection string. */
  readonly url: string;
}

export interface JwtConfig {
  /** Absolute or project-relative path to the RSA/EC private signing key. */
  readonly privateKeyPath: string;
  /** Absolute or project-relative path to the matching public key. */
  readonly publicKeyPath: string;
  /** Access-token lifetime, in seconds. */
  readonly ttlSeconds: number;
}

export interface RateLimitConfig {
  /** Sliding window length, in seconds. */
  readonly ttl: number;
  /** Maximum requests allowed per window. */
  readonly max: number;
}

export interface AppConfig {
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  /** Relaxes safety rails and enables seeded demo data. Never true in production. */
  readonly demoMode: boolean;
  readonly http: HttpConfig;
  readonly database: DatabaseConfig;
  readonly jwt: JwtConfig;
  readonly rateLimit: RateLimitConfig;
}
