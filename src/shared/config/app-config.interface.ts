// The only shape the rest of the app reads configuration from. Nothing outside
// this folder touches process.env.

export type NodeEnv = 'development' | 'test' | 'production';

export interface HttpConfig {
  readonly port: number;
}

export interface DatabaseConfig {
  readonly url: string;
}

export interface JwtConfig {
  readonly privateKeyPath: string;
  readonly publicKeyPath: string;
  readonly ttlSeconds: number;
}

export interface FxConfig {
  readonly quoteTtlSeconds: number;
}

export interface RateLimitConfig {
  readonly ttl: number;
  readonly max: number;
}

export interface AppConfig {
  readonly nodeEnv: NodeEnv;
  readonly isProduction: boolean;
  // Relaxes safety rails and exposes demo-only routes. Never true in production.
  readonly demoMode: boolean;
  readonly http: HttpConfig;
  readonly database: DatabaseConfig;
  readonly jwt: JwtConfig;
  readonly fx: FxConfig;
  readonly rateLimit: RateLimitConfig;
}
