// Mirrors the ledger's HTTP contract. Every monetary field is a decimal
// STRING: a JSON number is a float, and a float is how a ledger loses a cent.

export const CURRENCIES = ['USD', 'MXN', 'EUR', 'GBP', 'JPY'] as const;
export type Currency = (typeof CURRENCIES)[number];

export interface Money {
  amount: string;
  currency: Currency;
}

export type Direction = 'DEBIT' | 'CREDIT';

// Resulting balance per account the entry touched, keyed by account id.
export type Balances = Record<string, string>;

export interface AccessToken {
  accessToken: string;
  expiresIn: number;
  tokenType: string;
}

export interface Balance {
  accountId: string;
  balance: string;
  currency: Currency;
}

export interface StatementLine {
  entryId: string;
  type: string;
  occurredAt: string;
  direction: Direction;
  amount: string;
  currency: Currency;
  counterparties: string[];
  reference?: string;
}

export interface CashMovementResult {
  entryId: string;
  postedAt: string;
  amount: Money;
  balance: string;
  replayed: boolean;
}

export interface TransferResult {
  entryId: string;
  postedAt: string;
  amount: Money;
  balances: Balances;
  replayed: boolean;
}

export interface FxTransferResult {
  entryId: string;
  postedAt: string;
  sent: Money;
  received: Money;
  rate: string;
  quoteId: string;
  balances: Balances;
  replayed: boolean;
}

export interface ReversalResult {
  entryId: string;
  reversalOf: string;
  postedAt: string;
  balances: Balances;
  replayed: boolean;
}

export interface Quote {
  quoteId: string;
  fromCurrency: Currency;
  toCurrency: Currency;
  rate: string;
  quotedAt: string;
  expiresAt: string;
  expiresInSeconds: number;
}

export interface LedgerCounts {
  entries: number;
  postings: number;
  accounts: number;
}

export interface TrialBalanceLine {
  currency: Currency;
  debits: string;
  credits: string;
  difference: string;
  balanced: boolean;
}

export interface BalanceDiscrepancy {
  accountId: string;
  currency: Currency;
  materialised: string;
  recomputed: string;
  difference: string;
}

export interface ChainBreak {
  entryId: string;
  sequence: number;
  reason: 'CONTENT_ALTERED' | 'LINK_BROKEN';
  expected: string;
  found: string;
}

export interface FxPosition {
  accountId: string;
  currency: Currency;
  balance: string;
}

export interface Reconciliation {
  status: 'BALANCED' | 'BREAKS_FOUND';
  counts: LedgerCounts;
  trialBalance: TrialBalanceLine[];
  balanceDiscrepancies: BalanceDiscrepancy[];
  chain: { entriesVerified: number; breaks: ChainBreak[] };
  fxPosition: FxPosition[];
  breakCount: number;
}

export type TamperKind = 'EDIT_BALANCE' | 'EDIT_POSTING' | 'DELETE_ENTRY';

export interface TamperResult {
  kind: TamperKind;
  target: string;
  note: string;
}

// Request payloads.

export interface CashMovementInput {
  amount: Money;
  reference?: string;
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: Money;
  reference?: string;
}

export interface FxTransferInput {
  fromAccountId: string;
  toAccountId: string;
  fromAmount: Money;
  quoteId: string;
  toCurrency: Currency;
  reference?: string;
}

export interface ReversalInput {
  entryId: string;
  reason: string;
}

export interface QuoteInput {
  fromCurrency: Currency;
  toCurrency: Currency;
}

export interface StatementParams {
  limit?: number;
  before?: string;
}
