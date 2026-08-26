import { DynamicModule, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { AppConfigService } from '@/shared/config';
import { loadAppConfig } from '@/shared/config/env.loader';
import { Clock, SystemClock } from '@/shared/kernel/ports/clock';
import { IdGenerator, UuidGenerator } from '@/shared/kernel/ports/id-generator';

import { PostCashMovementHandler } from './application/commands/post-cash-movement';
import { PostFxTransferHandler } from './application/commands/post-fx-transfer';
import { PostTransferHandler } from './application/commands/post-transfer';
import { RequestQuoteHandler } from './application/commands/request-quote';
import { ReverseEntryHandler } from './application/commands/reverse-entry';
import { GetBalanceHandler } from './application/queries/get-balance';
import { GetStatementHandler } from './application/queries/get-statement';
import { ReconcileHandler } from './application/queries/reconcile';
import { AccountsController } from './infrastructure/http/accounts.controller';
import { DemoTamperController } from './infrastructure/http/demo-tamper.controller';
import { AccountOwnershipGuard } from './infrastructure/http/guards/account-ownership.guard';
import { QuotesController } from './infrastructure/http/quotes.controller';
import { ReconciliationController } from './infrastructure/http/reconciliation.controller';
import { TransfersController } from './infrastructure/http/transfers.controller';
import type { UnitOfWork } from './domain/ports/unit-of-work';
import { LoggingEventPublisher } from './infrastructure/outbox/logging-publisher';
import { OutboxDispatcher } from './infrastructure/outbox/outbox.dispatcher';
import { PostgresUnitOfWork } from './infrastructure/persistence/unit-of-work.postgres';
import { FixedTableRateProvider } from './infrastructure/pricing/fixed-table.rate-provider';
import type { RateProvider } from './domain/ports/rate-provider';
import {
  CLOCK,
  DATA_SOURCE,
  EVENT_PUBLISHER,
  ID_GENERATOR,
  RATE_PROVIDER,
  UNIT_OF_WORK,
} from './ledger.tokens';

// Handlers are plain classes, so they are wired by factory rather than by
// decorator. Nothing in application/ imports the framework.
@Module({
  controllers: [
    TransfersController,
    AccountsController,
    QuotesController,
    ReconciliationController,
  ],
  providers: [
    {
      provide: DATA_SOURCE,
      inject: [AppConfigService],
      useFactory: async (config: AppConfigService) => {
        const dataSource = new DataSource({
          type: 'postgres',
          url: config.database.url,
          synchronize: false,
          logging: false,
          extra: { max: 20, connectionTimeoutMillis: 5_000 },
        });
        return dataSource.initialize();
      },
    },
    {
      provide: UNIT_OF_WORK,
      inject: [DATA_SOURCE],
      useFactory: (dataSource: DataSource) =>
        new PostgresUnitOfWork(dataSource),
    },
    { provide: EVENT_PUBLISHER, useClass: LoggingEventPublisher },
    OutboxDispatcher,
    { provide: CLOCK, useClass: SystemClock },
    { provide: RATE_PROVIDER, useClass: FixedTableRateProvider },
    { provide: ID_GENERATOR, useClass: UuidGenerator },
    AccountOwnershipGuard,
    {
      provide: PostTransferHandler,
      inject: [UNIT_OF_WORK, CLOCK, ID_GENERATOR],
      useFactory: (unitOfWork: UnitOfWork, clock: Clock, ids: IdGenerator) =>
        new PostTransferHandler(unitOfWork, clock, ids),
    },
    {
      provide: PostFxTransferHandler,
      inject: [UNIT_OF_WORK, CLOCK, ID_GENERATOR],
      useFactory: (unitOfWork: UnitOfWork, clock: Clock, ids: IdGenerator) =>
        new PostFxTransferHandler(unitOfWork, clock, ids),
    },
    {
      provide: RequestQuoteHandler,
      inject: [
        UNIT_OF_WORK,
        RATE_PROVIDER,
        CLOCK,
        ID_GENERATOR,
        AppConfigService,
      ],
      useFactory: (
        unitOfWork: UnitOfWork,
        rates: RateProvider,
        clock: Clock,
        ids: IdGenerator,
        config: AppConfigService,
      ) =>
        new RequestQuoteHandler(
          unitOfWork,
          rates,
          clock,
          ids,
          config.fx.quoteTtlSeconds,
        ),
    },
    {
      provide: PostCashMovementHandler,
      inject: [UNIT_OF_WORK, CLOCK, ID_GENERATOR],
      useFactory: (unitOfWork: UnitOfWork, clock: Clock, ids: IdGenerator) =>
        new PostCashMovementHandler(unitOfWork, clock, ids),
    },
    {
      provide: ReverseEntryHandler,
      inject: [UNIT_OF_WORK, CLOCK, ID_GENERATOR],
      useFactory: (unitOfWork: UnitOfWork, clock: Clock, ids: IdGenerator) =>
        new ReverseEntryHandler(unitOfWork, clock, ids),
    },
    {
      provide: GetBalanceHandler,
      inject: [UNIT_OF_WORK],
      useFactory: (unitOfWork: UnitOfWork) => new GetBalanceHandler(unitOfWork),
    },
    {
      provide: ReconcileHandler,
      inject: [UNIT_OF_WORK],
      useFactory: (unitOfWork: UnitOfWork) => new ReconcileHandler(unitOfWork),
    },
    {
      provide: GetStatementHandler,
      inject: [UNIT_OF_WORK],
      useFactory: (unitOfWork: UnitOfWork) =>
        new GetStatementHandler(unitOfWork),
    },
  ],
  exports: [UNIT_OF_WORK],
})
export class LedgerModule {
  /**
   * Adds the demo-only tamper route when, and only when, demo mode is on.
   *
   * The flag is read here rather than injected because controllers are decided
   * while the module graph is being built, before any provider — including
   * `AppConfigService` — has been instantiated. `loadAppConfig()` is the same
   * validated view of the environment that `AppConfigService.demoMode` serves,
   * read through `shared/config` rather than off `process.env`.
   *
   * Registering nothing is deliberate. A route that exists and refuses is
   * still a route: it shows up in the OpenAPI document and is one bad guard
   * away from working. With demo mode off there is no handler, so the router
   * answers 404 because there is genuinely nothing there.
   */
  static register(): DynamicModule {
    return {
      module: LedgerModule,
      controllers: loadAppConfig().demoMode ? [DemoTamperController] : [],
    };
  }
}
