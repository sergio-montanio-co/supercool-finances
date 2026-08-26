import { motion } from 'motion/react';

import { Skeleton } from '@/components/atoms/skeleton';
import { Badge } from '@/components/atoms/ui/badge';
import { ChainReport } from '@/components/molecules/chain-report';
import { DiscrepancyList } from '@/components/molecules/discrepancy-list';
import { FxExposure } from '@/components/molecules/fx-exposure';
import { LedgerCounts } from '@/components/molecules/ledger-counts';
import { ReportSection } from '@/components/molecules/report-section';
import { TrialBalanceTable } from '@/components/molecules/trial-balance-table';
import type { Reconciliation } from '@/lib/api/types';
import { durations, easings } from '@/lib/motion';

export interface ReconciliationReportProps {
  report: Reconciliation;
  // An account id or entry id a tamper control just aimed at. Whichever
  // section caught it scrolls that row into view and rings it.
  spotlight?: string | null;
}

function BreakBadge({ count }: { count: number }) {
  return count === 0 ? (
    <Badge variant="credit">Clean</Badge>
  ) : (
    <Badge variant="danger">
      {count} {count === 1 ? 'break' : 'breaks'}
    </Badge>
  );
}

export function ReconciliationReport({
  report,
  spotlight = null,
}: ReconciliationReportProps) {
  const outOfBalance = report.trialBalance.filter(
    (line) => !line.balanced,
  ).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: durations.normal, ease: easings.out }}
      className="flex flex-col gap-4"
    >
      <ReportSection
        title="What is in the book"
        hint="Not a check — the size of the thing the three checks below are about. Postings never outnumber entries by less than two, because an entry with one leg is not an entry."
      >
        <LedgerCounts counts={report.counts} />
      </ReportSection>

      <ReportSection
        title="Trial balance"
        hint="Debits and credits summed per currency, straight from the postings. In a double-entry book they are the same number, so the difference is the amount by which the book fails to be one."
        badge={<BreakBadge count={outOfBalance} />}
        broken={outOfBalance > 0}
      >
        <TrialBalanceTable lines={report.trialBalance} />
      </ReportSection>

      <ReportSection
        title="Balance discrepancies"
        hint="Every stored balance recomputed from the postings behind it and compared. The stored figure is a cache with no append-only trigger on it; the postings are the record. Only accounts where the two disagree are listed."
        badge={<BreakBadge count={report.balanceDiscrepancies.length} />}
        broken={report.balanceDiscrepancies.length > 0}
      >
        <DiscrepancyList
          discrepancies={report.balanceDiscrepancies}
          spotlight={spotlight}
        />
      </ReportSection>

      <ReportSection
        title="Hash chain"
        hint="Each entry is sealed with a sha256 over its own contents and its predecessor's hash, from a fixed genesis hash forward. Editing a row changes its hash; removing one breaks the link of the row after it. Both are re-derived here rather than trusted."
        badge={<BreakBadge count={report.chain.breaks.length} />}
        broken={report.chain.breaks.length > 0}
      >
        <ChainReport
          entriesVerified={report.chain.entriesVerified}
          breaks={report.chain.breaks}
          spotlight={spotlight}
        />
      </ReportSection>

      <ReportSection
        title="FX exposure"
        hint="The bank's open position on each side of its exchanges — reported, never flagged. These legs are different units of account: pesos on one, dollars on the other. They are not supposed to cancel, and a desk that has sold dollars for pesos is meant to be holding pesos."
        badge={<Badge variant="outline">Position, not a check</Badge>}
      >
        <FxExposure position={report.fxPosition} />
      </ReportSection>
    </motion.div>
  );
}

export function ReconciliationReportSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      {[0, 1, 2, 3].map((section) => (
        <div
          key={section}
          className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
        >
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-full max-w-2xl" />
          <Skeleton className="h-24 w-full" />
        </div>
      ))}
    </div>
  );
}
