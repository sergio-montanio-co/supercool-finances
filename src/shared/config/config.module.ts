import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AppConfigService } from './app-config.service';
import { ENV_FILES } from './env.loader';
import { validateEnv } from './env.validation';

// Validation runs inside forRoot(), not at import time. Running it at import
// would make merely importing this file throw, which breaks tests that build
// their own environment on purpose.
@Module({})
export class AppConfigModule {
  static forRoot(): DynamicModule {
    return {
      module: AppConfigModule,
      global: true,
      imports: [
        ConfigModule.forRoot({
          cache: true,
          // Earlier files win, so a local override beats the committed default.
          envFilePath: [...ENV_FILES],
          validate: validateEnv,
        }),
      ],
      providers: [AppConfigService],
      // Re-export ConfigModule (not ConfigService) — the provider belongs to it.
      exports: [AppConfigService, ConfigModule],
    };
  }
}
