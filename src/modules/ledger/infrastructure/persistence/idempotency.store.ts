import { QueryRunner } from 'typeorm';

import {
  IdempotencyOutcome,
  IdempotencyStore,
} from '@/modules/ledger/domain/ports/idempotency.store';

interface IdempotencyRow {
  key: string;
  request_hash: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  response_body: unknown;
}

export class PostgresIdempotencyStore implements IdempotencyStore {
  constructor(private readonly queryRunner: QueryRunner) {}

  async claim(key: string, requestHash: string): Promise<IdempotencyOutcome> {
    const inserted: { key: string }[] = await this.queryRunner.query(
      `INSERT INTO idempotency_records (key, request_hash, status)
       VALUES ($1, $2, 'IN_PROGRESS')
       ON CONFLICT (key) DO NOTHING
       RETURNING key`,
      [key, requestHash],
    );

    if (inserted.length > 0) return { kind: 'PROCEED' };

    const rows: IdempotencyRow[] = await this.queryRunner.query(
      `SELECT key, request_hash, status, response_body
         FROM idempotency_records
        WHERE key = $1`,
      [key],
    );

    const existing = rows[0];
    if (existing.request_hash !== requestHash) return { kind: 'CONFLICT' };
    if (existing.status === 'COMPLETED') {
      return { kind: 'REPLAY', response: existing.response_body };
    }

    return { kind: 'IN_FLIGHT' };
  }

  async complete(
    key: string,
    response: unknown,
    entryId?: string,
  ): Promise<void> {
    await this.queryRunner.query(
      `UPDATE idempotency_records
          SET status = 'COMPLETED',
              response_body = $2::jsonb,
              entry_id = $3
        WHERE key = $1
          AND status = 'IN_PROGRESS'`,
      [key, JSON.stringify(response ?? null), entryId ?? null],
    );
  }
}
