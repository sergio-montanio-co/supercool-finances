import { QueryRunner } from 'typeorm';

import { FxQuote } from '@/modules/ledger/domain/entities/fx-quote';
import { QuoteRepository } from '@/modules/ledger/domain/ports/quote.repository';
import {
  FxQuoteMapper,
  FxQuoteRow,
} from '@/modules/ledger/infrastructure/persistence/mappers/fx-quote.mapper';

const SELECT_COLUMNS = `id, from_currency, to_currency, scaled_rate,
                        quoted_at, expires_at, consumed_at, consumed_by_entry`;

export class PostgresQuoteRepository implements QuoteRepository {
  constructor(private readonly queryRunner: QueryRunner) {}

  async issue(quote: FxQuote): Promise<void> {
    await this.queryRunner.query(
      `INSERT INTO fx_quotes (
                id,
                from_currency,
                to_currency,
                scaled_rate,
                quoted_at,
                expires_at
            )
            VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        quote.id,
        quote.rate.from.code,
        quote.rate.to.code,
        quote.rate.scaledRate.toString(),
        quote.quotedAt,
        quote.expiresAt,
      ],
    );
  }

  async findById(id: string): Promise<FxQuote | null> {
    const rows: FxQuoteRow[] = await this.queryRunner.query(
      `SELECT ${SELECT_COLUMNS} FROM fx_quotes WHERE id = $1`,
      [id],
    );
    return rows.length === 0 ? null : FxQuoteMapper.toDomain(rows[0]);
  }

  // The WHERE clause is the guarantee: two readers, one matching UPDATE.
  async consume(id: string, entryId: string, at: Date): Promise<boolean> {
    const result: [unknown[], number] = await this.queryRunner.query(
      `UPDATE fx_quotes
                SET consumed_at = $3, consumed_by_entry = $2
              WHERE id = $1 AND consumed_at IS NULL`,
      [id, entryId, at],
    );
    return result[1] === 1;
  }
}
