import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import type { EventPublisher } from '@/modules/ledger/domain/ports/event-publisher';

import { DATA_SOURCE, EVENT_PUBLISHER } from '../../ledger.tokens';
import { OutboxWorker } from './outbox.worker';

const POLL_INTERVAL_MS = 1_000;

@Injectable()
export class OutboxDispatcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private readonly worker: OutboxWorker;
  private timer?: NodeJS.Timeout;
  private draining = false;

  constructor(
    @Inject(DATA_SOURCE) dataSource: DataSource,
    @Inject(EVENT_PUBLISHER) publisher: EventPublisher,
  ) {
    this.worker = new OutboxWorker(dataSource, publisher);
  }

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), POLL_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    // A slow drain must not stack up behind itself.
    if (this.draining) return;
    this.draining = true;

    try {
      await this.worker.drainOnce();
    } catch (error) {
      this.logger.error(
        `Outbox drain failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.draining = false;
    }
  }
}
