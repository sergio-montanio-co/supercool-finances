import { Logger } from '@nestjs/common';

// Only leaf config modules are imported eagerly: pulling in `AppModule` would
// evaluate `ConfigModule.forRoot()` and surface a bad `.env` as a Nest
// initialization stack trace instead of the readable listing below.
import { loadAppConfig } from './shared/config/env.loader';
import { EnvValidationError } from './shared/config/env.validation';

async function bootstrap() {
  const config = loadAppConfig();

  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('./app.module.js');
  const { AppConfigService } =
    await import('./shared/config/app-config.service.js');

  const app = await NestFactory.create(AppModule, { abortOnError: false });

  await app.listen(app.get(AppConfigService).http.port);

  new Logger('Bootstrap').log(
    `Listening on port ${config.http.port} (${config.nodeEnv}${config.demoMode ? ', demo mode' : ''})`,
  );
}

bootstrap().catch((error: unknown) => {
  // Config problems get the readable listing; anything else gets a full stack.
  if (error instanceof EnvValidationError) {
    console.error(`\n${error.message}\n`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
