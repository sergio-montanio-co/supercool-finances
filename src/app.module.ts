import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, seconds } from '@nestjs/throttler';

import { IamModule } from './modules/iam/iam.module';
import { JwtAuthGuard } from './modules/iam/jwt-auth.guard';
import { SubjectThrottlerGuard } from './modules/iam/rate-limit.guard';
import { AuthController } from './modules/iam/auth.controller';
import { LedgerModule } from './modules/ledger/ledger.module';
import { AppConfigModule, AppConfigService } from './shared/config';
import { ProblemDetailsFilter } from './shared/http/problem-details.filter';
import { RequestContextMiddleware } from './shared/http/request-context.middleware';

@Module({
  imports: [
    AppConfigModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => [
        { ttl: seconds(config.rateLimit.ttl), limit: config.rateLimit.max },
      ],
    }),
    IamModule,
    // `register()` rather than the class: the demo tamper route is only added
    // to the graph when demo mode is on, so with it off the route does not
    // exist at all.
    LedgerModule.register(),
  ],
  controllers: [AuthController],
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    // Order matters: authentication runs first so the limiter can track by
    // identity rather than by IP.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: SubjectThrottlerGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*path');
  }
}
