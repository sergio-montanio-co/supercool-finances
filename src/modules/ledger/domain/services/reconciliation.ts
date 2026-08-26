import { Currency } from '@/shared/kernel/currency';
import { Money } from '@/shared/kernel/money';

import type {
  AccountBalanceSnapshot,
  BalanceDiscrepancy,
  CurrencyTotals,
  LedgerCounts,
} from '../ports/reconciliation.repository';
import type { ChainVerification } from './hash-chain';

interface TrialBalanceLine {
  currency: string;
  debits: string;
  credits: string;
  difference: string;
  balanced: boolean;
}

export interface ReconciliationReport {
  status: 'BALANCED' | 'BREAKS_FOUND';
  counts: LedgerCounts;
  trialBalance: TrialBalanceLine[];
  balanceDiscrepancies: (BalanceDiscrepancy & { difference: string })[];
  chain: ChainVerification;
  fxPosition: AccountBalanceSnapshot[];
  breakCount: number;
}

export interface ReconciliationInput {
  totals: CurrencyTotals[];
  discrepancies: BalanceDiscrepancy[];
  chain: ChainVerification;
  fxPosition: AccountBalanceSnapshot[];
  counts: LedgerCounts;
}

const difference = (currency: string, left: string, right: string): string => {
  const unit = Currency.fromCode(currency);
  return Money.fromMinorUnits(BigInt(left) - BigInt(right), unit).toDecimalString();
};

const asDecimal = (currency: string, minorUnits: string): string =>
  Money.fromMinorUnits(BigInt(minorUnits), Currency.fromCode(currency)).toDecimalString();

// Pure: takes facts the repository gathered and decides whether the book is
// sound. Three independent checks, because they fail for different reasons.
export function buildReconciliationReport(
  input: ReconciliationInput,
): ReconciliationReport {
  const trialBalance: TrialBalanceLine[] = input.totals.map((total) => ({
    currency: total.currency,
    debits: asDecimal(total.currency, total.debits),
    credits: asDecimal(total.currency, total.credits),
    difference: difference(total.currency, total.debits, total.credits),
    balanced: BigInt(total.debits) === BigInt(total.credits),
  }));

  const balanceDiscrepancies = input.discrepancies.map((item) => ({
    ...item,
    materialised: asDecimal(item.currency, item.materialised),
    recomputed: asDecimal(item.currency, item.recomputed),
    difference: difference(item.currency, item.materialised, item.recomputed),
  }));

  const breakCount =
    trialBalance.filter((line) => !line.balanced).length +
    balanceDiscrepancies.length +
    input.chain.breaks.length;

  return {
    status: breakCount === 0 ? 'BALANCED' : 'BREAKS_FOUND',
    counts: input.counts,
    trialBalance,
    balanceDiscrepancies,
    chain: input.chain,
    // Reported, never flagged: an open FX position is the business, not a fault.
    fxPosition: input.fxPosition.map((item) => ({
      ...item,
      balance: asDecimal(item.currency, item.balance),
    })),
    breakCount,
  };
}
