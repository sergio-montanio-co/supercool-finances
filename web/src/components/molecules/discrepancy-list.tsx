import { AccountId } from '@/components/atoms/account-id';
import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import type { BalanceDiscrepancy } from '@/lib/api/types';
import { labelForAccount } from '@/lib/directory';
import { useSpotlight } from '@/lib/use-spotlight';
import { cn } from '@/lib/utils';

export interface DiscrepancyListProps {
  discrepancies: readonly BalanceDiscrepancy[];
  // The account a tamper control just aimed at, if it is one of these.
  spotlight?: string | null;
}

function Figure({
  label,
  amount,
  currency,
  hint,
  tone,
}: {
  label: string;
  amount: string;
  currency: string;
  hint: string;
  tone: 'neutral' | 'break';
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <Money
        amount={amount}
        currency={currency}
        tone={tone}
        animateChanges={false}
      />
      <span className="text-xs text-muted-foreground">{hint}</span>
    </div>
  );
}

function DiscrepancyCard({
  discrepancy,
  spotlit,
}: {
  discrepancy: BalanceDiscrepancy;
  spotlit: boolean;
}) {
  const ref = useSpotlight<HTMLLIElement>(spotlit);

  return (
    <li
      ref={ref}
      data-account={discrepancy.accountId}
      className={cn(
        'flex flex-col gap-4 rounded-md border p-4',
        'break-pulse',
        spotlit && 'ring-2 ring-destructive ring-offset-2 ring-offset-card',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">
          {labelForAccount(discrepancy.accountId)}
        </span>
        <Badge variant="outline">{discrepancy.currency}</Badge>
        <AccountId id={discrepancy.accountId} className="ml-auto" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Figure
          label="Materialised"
          amount={discrepancy.materialised}
          currency={discrepancy.currency}
          hint="What the balance table says."
          tone="break"
        />
        <Figure
          label="Recomputed"
          amount={discrepancy.recomputed}
          currency={discrepancy.currency}
          hint="What the postings add up to."
          tone="neutral"
        />
        <Figure
          label="Difference"
          amount={discrepancy.difference}
          currency={discrepancy.currency}
          hint="Money with no entry behind it."
          tone="break"
        />
      </div>
    </li>
  );
}

export function DiscrepancyList({
  discrepancies,
  spotlight = null,
}: DiscrepancyListProps) {
  if (discrepancies.length === 0) {
    return (
      <p className="rounded-md border border-money-500/30 bg-money-500/5 px-4 py-6 text-sm">
        Every stored balance equals the sum of the postings behind it. Nothing
        holds a figure the journal cannot account for.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {discrepancies.map((discrepancy) => (
        <DiscrepancyCard
          key={discrepancy.accountId}
          discrepancy={discrepancy}
          spotlit={spotlight === discrepancy.accountId}
        />
      ))}
    </ul>
  );
}
