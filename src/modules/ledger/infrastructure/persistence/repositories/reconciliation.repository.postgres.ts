import { QueryRunner } from 'typeorm';

import type {
  AccountBalanceSnapshot,
  BalanceDiscrepancy,
  CurrencyTotals,
  LedgerCounts,
  ReconciliationRepository,
} from '@/modules/ledger/domain/ports/reconciliation.repository';

// The normal-balance rule, restated in SQL because the aggregation has to run
// in the database. Kept honest by a test that asserts it agrees with Account.
const NORMAL_SIDE = `CASE WHEN a.type IN ('ASSET','EXPENSE') THEN 'DEBIT' ELSE 'CREDIT' END`;

export class PostgresReconciliationRepository
  implements ReconciliationRepository
{
  constructor(private readonly queryRunner: QueryRunner) {}

  trialBalance(): Promise<CurrencyTotals[]> {
    return this.queryRunner.query(
      `SELECT currency,
              SUM(CASE WHEN direction = 'DEBIT'  THEN amount_minor ELSE 0 END)::text AS debits,
              SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END)::text AS credits
         FROM postings
        GROUP BY currency
        ORDER BY currency`,
    );
  }

  // Returns only the rows that disagree, so an empty result is the good case.
  balanceDiscrepancies(): Promise<BalanceDiscrepancy[]> {
    return this.queryRunner.query(
      `WITH recomputed AS (
          SELECT a.id AS account_id,
                 a.currency,
                 COALESCE(SUM(
                   CASE WHEN p.direction = ${NORMAL_SIDE}
                        THEN  p.amount_minor
                        ELSE -p.amount_minor
                   END
                 ), 0) AS balance_minor
            FROM accounts a
            LEFT JOIN postings p ON p.account_id = a.id
           GROUP BY a.id, a.currency
       )
       SELECT r.account_id      AS "accountId",
              r.currency        AS currency,
              b.balance_minor::text AS materialised,
              r.balance_minor::text AS recomputed
         FROM recomputed r
         JOIN account_balances b ON b.account_id = r.account_id
        WHERE b.balance_minor <> r.balance_minor
        ORDER BY r.account_id`,
    );
  }

  fxPosition(): Promise<AccountBalanceSnapshot[]> {
    return this.queryRunner.query(
      `SELECT b.account_id AS "accountId",
              b.currency   AS currency,
              b.balance_minor::text AS balance
         FROM account_balances b
        WHERE b.account_id LIKE 'system:fx_clearing:%'
        ORDER BY b.account_id`,
    );
  }

  async counts(): Promise<LedgerCounts> {
    const rows: { entries: string; postings: string; accounts: string }[] =
      await this.queryRunner.query(
        `SELECT (SELECT count(*) FROM journal_entries)::text AS entries,
                (SELECT count(*) FROM postings)::text        AS postings,
                (SELECT count(*) FROM accounts)::text        AS accounts`,
      );

    return {
      entries: Number(rows[0].entries),
      postings: Number(rows[0].postings),
      accounts: Number(rows[0].accounts),
    };
  }
}
