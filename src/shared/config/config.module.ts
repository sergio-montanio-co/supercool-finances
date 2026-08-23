import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AppConfigService } from './app-config.service';
import { ENV_FILES } from './env.loader';
import { validateEnv } from './env.validation';

/**
 * Global configuration module. Import `AppConfigModule.forRoot()` once in
 * `AppModule`; `AppConfigService` is then injectable anywhere without a local
 * import.
 *
 * Validation runs inside `forRoot()`, i.e. while the app is being constructed —
 * so an invalid environment aborts `NestFactory.create()` and no listener is
 * ever bound. It is deliberately NOT run at module *import* time: that would
 * make merely importing this file (or the barrel, or a type from it) throw,
 * which breaks tests that legitimately construct their own environment.
 */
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
