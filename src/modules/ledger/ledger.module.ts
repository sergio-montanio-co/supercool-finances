import { Module } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { AppConfigService } from '@/shared/config';
import { Clock, SystemClock } from '@/shared/kernel/ports/clock';
import { IdGenerator, UuidGenerator } from '@/shared/kernel/ports/id-generator';

import { PostCashMovementHandler } from './application/commands/post-cash-movement';
import { PostFxTransferHandler } from './application/commands/post-fx-transfer';
import { PostTransferHandler } from './application/commands/post-transfer';
import { ReverseEntryHandler } from './application/commands/reverse-entry';
import { GetBalanceHandler } from './application/queries/get-balance';
import { GetStatementHandler } from './application/queries/get-statement';
import { AccountsController } from './infrastructure/http/accounts.controller';
import { AccountOwnershipGuard } from './infrastructure/http/guards/account-ownership.guard';
import { TransfersController } from './infrastructure/http/transfers.controller';
import type { UnitOfWork } from './domain/ports/unit-of-work';
import { LoggingEventPublisher } from './infrastructure/outbox/logging-publisher';
import { OutboxDispatcher } from './infrastructure/outbox/outbox.dispatcher';
import { PostgresUnitOfWork } from './infrastructure/persistence/unit-of-work.postgres';
import {
  CLOCK,
  DATA_SOURCE,
  EVENT_PUBLISHER,
  ID_GENERATOR,
  UNIT_OF_WORK,
} from './ledger.tokens';

// Handlers are plain classes, so they are wired by factory rather than by
// decorator. Nothing in application/ imports the framework.
@Module({
  controllers: [TransfersController, AccountsController],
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
      provide: GetStatementHandler,
      inject: [UNIT_OF_WORK],
      useFactory: (unitOfWork: UnitOfWork) =>
        new GetStatementHandler(unitOfWork),
    },
  ],
  exports: [UNIT_OF_WORK],
})
export class LedgerModule {}
