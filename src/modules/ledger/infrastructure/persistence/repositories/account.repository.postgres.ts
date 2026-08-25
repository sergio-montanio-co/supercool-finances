import { QueryRunner } from 'typeorm';

import { Account } from '@/modules/ledger/domain/entities/account';
import { AccountRepository } from '@/modules/ledger/domain/ports/account.repository';
import { AccountMapper } from '@/modules/ledger/infrastructure/persistence/mappers/account.mapper';

interface AccountRow {
  id: string;
  owner_id: string | null;
  type: string;
  currency: string;
  status: string;
  allows_negative_balance: boolean;
}

export class PostgresAccountRepository implements AccountRepository {
  constructor(private readonly queryRunner: QueryRunner) {}

  async findById(id: string): Promise<Account | null> {
    const rows: AccountRow[] = await this.queryRunner.query(
      `SELECT
                id,
                owner_id,
                type,
                currency,
                status,
                allows_negative_balance
            FROM accounts
            WHERE id = $1`,
      [id],
    );

    if (rows.length === 0) return null;
    return AccountMapper.toDomain(rows[0]);
  }

  async findByIds(ids: string[]): Promise<Map<string, Account>> {
    if (ids.length === 0) return new Map();

    const unique = [...new Set(ids)].sort();
    const rows: AccountRow[] = await this.queryRunner.query(
      `SELECT
                id,
                owner_id,
                type,
                currency,
                status,
                allows_negative_balance
            FROM accounts
            WHERE id = ANY($1)
            ORDER BY id`,
      [unique],
    );

    return new Map(
      rows.map((row) => {
        const account = AccountMapper.toDomain(row);
        return [account.id, account];
      }),
    );
  }

  async findByOwnerId(ownerId: string): Promise<Account[]> {
    const rows: AccountRow[] = await this.queryRunner.query(
      `SELECT
                id,
                owner_id,
                type,
                currency,
                status,
                allows_negative_balance
            FROM accounts
            WHERE owner_id = $1
            ORDER BY id`,
      [ownerId],
    );

    return rows.map(AccountMapper.toDomain);
  }

  async insert(account: Account): Promise<void> {
    const row = AccountMapper.toRow(account);

    await this.queryRunner.query(
      `INSERT INTO accounts (
                id,
                owner_id,
                type,
                currency,
                status,
                allows_negative_balance
            )
            VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        row.id,
        row.owner_id,
        row.type,
        row.currency,
        row.status,
        row.allows_negative_balance,
      ],
    );

    await this.queryRunner.query(
      `INSERT INTO account_balances (
                account_id,
                currency,
                balance_minor
            )
            VALUES ($1, $2, $3)`,
      [account.id, account.currency.code, '0'],
    );
  }
}
