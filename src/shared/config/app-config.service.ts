import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type {
  AppConfig,
  DatabaseConfig,
  FxConfig,
  HttpConfig,
  JwtConfig,
  NodeEnv,
  RateLimitConfig,
} from './app-config.interface';

// Every value here is guaranteed present and well-formed — the process would not
// have booted otherwise — so callers never need null checks or casts.
@Injectable()
export class AppConfigService implements AppConfig {
  constructor(private readonly config: ConfigService<AppConfig, true>) {}

  get nodeEnv(): NodeEnv {
    return this.config.get('nodeEnv', { infer: true });
  }

  get isProduction(): boolean {
    return this.config.get('isProduction', { infer: true });
  }

  get demoMode(): boolean {
    return this.config.get('demoMode', { infer: true });
  }

  get http(): HttpConfig {
    return this.config.get('http', { infer: true });
  }

  get database(): DatabaseConfig {
    return this.config.get('database', { infer: true });
  }

  get jwt(): JwtConfig {
    return this.config.get('jwt', { infer: true });
  }

  get fx(): FxConfig {
    return this.config.get('fx', { infer: true });
  }

  get rateLimit(): RateLimitConfig {
    return this.config.get('rateLimit', { infer: true });
  }
}
