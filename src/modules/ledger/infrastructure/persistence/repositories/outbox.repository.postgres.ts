import { QueryRunner } from 'typeorm';

import type {
  OutboxEvent,
  OutboxRepository,
} from '@/modules/ledger/domain/ports/outbox.repository';

export class PostgresOutboxRepository implements OutboxRepository {
  constructor(private readonly queryRunner: QueryRunner) {}

  async enqueue(event: OutboxEvent): Promise<void> {
    await this.queryRunner.query(
      `INSERT INTO outbox_events (id, entry_id, type, payload)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [event.id, event.entryId, event.type, JSON.stringify(event.payload)],
    );
  }
}
