import { Logger } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';

import type { EventPublisher } from '@/modules/ledger/domain/ports/event-publisher';
import type { OutboxEvent } from '@/modules/ledger/domain/ports/outbox.repository';

export interface OutboxWorkerOptions {
  batchSize?: number;
  maxAttempts?: number;
  baseBackoffSeconds?: number;
}

export interface DrainResult {
  published: number;
  retried: number;
  parked: number;
}

interface PendingRow {
  id: string;
  entry_id: string;
  type: string;
  payload: Record<string, unknown>;
  attempts: number;
}

const DEFAULTS = { batchSize: 20, maxAttempts: 5, baseBackoffSeconds: 2 };

export class OutboxWorker {
  private readonly logger = new Logger(OutboxWorker.name);
  private readonly options: Required<OutboxWorkerOptions>;

  constructor(
    private readonly dataSource: DataSource,
    private readonly publisher: EventPublisher,
    options: OutboxWorkerOptions = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
  }

  async drainOnce(): Promise<DrainResult> {
    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction('READ COMMITTED');

    const result: DrainResult = { published: 0, retried: 0, parked: 0 };

    try {
      const pending = await this.claim(runner);

      for (const row of pending) {
        const event: OutboxEvent = {
          id: row.id,
          entryId: row.entry_id,
          type: row.type,
          payload: row.payload,
        };

        try {
          await this.publisher.publish(event);
          await this.markPublished(runner, row.id);
          result.published += 1;
        } catch (error) {
          const parked = await this.recordFailure(runner, row, error);
          if (parked) result.parked += 1;
          else result.retried += 1;
        }
      }

      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }

    return result;
  }

  // SKIP LOCKED is what lets several workers run at once: each claims rows the
  // others are not holding instead of queueing behind them.
  private claim(runner: QueryRunner): Promise<PendingRow[]> {
    return runner.query(
      `SELECT id, entry_id, type, payload, attempts
         FROM outbox_events
        WHERE status = 'PENDING'
          AND next_attempt_at <= now()
        ORDER BY created_at
        LIMIT $1
          FOR UPDATE SKIP LOCKED`,
      [this.options.batchSize],
    );
  }

  private async markPublished(
    runner: QueryRunner,
    id: string,
  ): Promise<void> {
    await runner.query(
      `UPDATE outbox_events
          SET status = 'PUBLISHED', published_at = now(), last_error = NULL
        WHERE id = $1`,
      [id],
    );
  }

  private async recordFailure(
    runner: QueryRunner,
    row: PendingRow,
    error: unknown,
  ): Promise<boolean> {
    const attempts = row.attempts + 1;
    const park = attempts >= this.options.maxAttempts;
    const message = error instanceof Error ? error.message : String(error);

    if (park) {
      // Parked rather than dropped: an event nobody could deliver is an
      // operational problem to look at, not garbage to discard.
      this.logger.error(
        `Parking outbox event ${row.id} after ${attempts} attempts: ${message}`,
      );
    }

    const backoff =
      this.options.baseBackoffSeconds * Math.pow(2, row.attempts);

    await runner.query(
      `UPDATE outbox_events
          SET attempts = $2,
              status = $3,
              last_error = $4,
              next_attempt_at = now() + ($5 || ' seconds')::interval
        WHERE id = $1`,
      [row.id, attempts, park ? 'PARKED' : 'PENDING', message, String(backoff)],
    );

    return park;
  }
}
