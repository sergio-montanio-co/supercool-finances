export interface CurrencyTotals {
  currency: string;
  debits: string;
  credits: string;
}

export interface BalanceDiscrepancy {
  accountId: string;
  currency: string;
  materialised: string;
  recomputed: string;
}

export interface AccountBalanceSnapshot {
  accountId: string;
  currency: string;
  balance: string;
}

export interface LedgerCounts {
  entries: number;
  postings: number;
  accounts: number;
}

export interface ReconciliationRepository {
  // Global sums per currency, straight from the postings.
  trialBalance(): Promise<CurrencyTotals[]>;
  // Only the accounts where the stored balance and the recomputed one disagree.
  balanceDiscrepancies(): Promise<BalanceDiscrepancy[]>;
  // Whatever the FX desk is holding on each side of its exchanges.
  fxPosition(): Promise<AccountBalanceSnapshot[]>;
  counts(): Promise<LedgerCounts>;
}
