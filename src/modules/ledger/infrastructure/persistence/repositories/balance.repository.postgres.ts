import { QueryRunner } from 'typeorm';
import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';
import { BalanceRepository } from '@/modules/ledger/domain/ports/balance.repository';
import { UnknownAccountError } from '@/modules/ledger/domain/errors';

interface BalanceRow {
  account_id: string;
  currency: string;
  balance_minor: string; // Postgres return BIGINT as string
}

export class PostgresBalanceRepository implements BalanceRepository {
  constructor(private readonly queryRunner: QueryRunner) {}

  private toMoney(row: BalanceRow): Money {
    return Money.fromMinorUnits(
      BigInt(row.balance_minor),
      Currency.fromCode(row.currency),
    );
  }

  private toMoneyMap(rows: BalanceRow[]): Map<string, Money> {
    return new Map(rows.map((r) => [r.account_id, this.toMoney(r)]));
  }

  async lockAndRead(accountIds: string[]): Promise<Map<string, Money>> {
    if (accountIds.length === 0) return new Map();
    const unique = [...new Set(accountIds)].sort();

    const rows: BalanceRow[] = await this.queryRunner.query(
      `SELECT account_id, currency, balance_minor
                FROM account_balances
             WHERE account_id = ANY($1)
             ORDER BY account_id
                FOR UPDATE`,
      [unique],
    );

    if (rows.length !== unique.length) {
      const found = new Set(rows.map((r) => r.account_id));
      const missing = unique.filter((id) => !found.has(id));
      throw new UnknownAccountError(missing);
    }

    return this.toMoneyMap(rows);
  }

  async read(accountId: string): Promise<Money> {
    const rows: BalanceRow[] = await this.queryRunner.query(
      `SELECT account_id, currency, balance_minor
                FROM account_balances
            WHERE account_id = $1`,
      [accountId],
    );

    if (rows.length === 0) throw new UnknownAccountError([accountId]);
    return this.toMoney(rows[0]);
  }

  async applyDeltas(deltas: Map<string, Money>): Promise<void> {
    for (const accountId of [...deltas.keys()].sort()) {
      const delta = deltas.get(accountId)!;

      await this.queryRunner.query(
        `UPDATE account_balances
                    SET balance_minor = balance_minor + $2,
                    updated_at    = now()
                WHERE account_id = $1
                    AND currency   = $3`,
        [accountId, delta.minorUnits.toString(), delta.currency.code],
      );
    }
  }

  async recomputeFromPostings(accountId: string): Promise<Money> {
    const rows = await this.queryRunner.query(
      `SELECT a.currency,
                COALESCE(SUM(
                    CASE
                        WHEN p.direction = norm.normal_side THEN  p.amount_minor
                        ELSE                                     -p.amount_minor
                    END
                ), 0) AS balance_minor
                FROM accounts a
                CROSS JOIN LATERAL (
                    SELECT CASE
                        WHEN a.type IN ('ASSET','EXPENSE') THEN 'DEBIT'
                        ELSE 'CREDIT'
                    END AS normal_side
                ) norm
                LEFT JOIN postings p ON p.account_id = a.id
            WHERE a.id = $1
            GROUP BY a.currency`,
      [accountId],
    );

    if (rows.length === 0) throw new UnknownAccountError([accountId]);
    return this.toMoney({ ...rows[0], account_id: accountId });
  }
}
