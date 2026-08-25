import { Logger, ValidationPipe, VersioningType } from '@nestjs/common';
import helmet from 'helmet';

import { loadAppConfig } from './shared/config/env.loader';
import { EnvValidationError } from './shared/config/env.validation';

async function bootstrap() {
  const config = loadAppConfig();

  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('./app.module.js');
  const { AppConfigService } = await import(
    './shared/config/app-config.service.js'
  );

  const app = await NestFactory.create(AppModule, {
    abortOnError: false,
    bodyParser: true,
    rawBody: false,
  });

  app.use(helmet());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      // Unknown properties are rejected rather than stripped: a caller sending
      // a field we do not understand is a caller we do not understand.
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  await app.listen(app.get(AppConfigService).http.port);

  new Logger('Bootstrap').log(
    `Listening on port ${config.http.port} (${config.nodeEnv}${config.demoMode ? ', demo mode' : ''})`,
  );
}

bootstrap().catch((error: unknown) => {
  if (error instanceof EnvValidationError) {
    console.error(`\n${error.message}\n`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
