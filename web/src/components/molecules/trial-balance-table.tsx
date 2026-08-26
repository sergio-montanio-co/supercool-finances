import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import type { TrialBalanceLine } from '@/lib/api/types';
import { cn } from '@/lib/utils';

const HEAD =
  'px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground';

export function TrialBalanceTable({
  lines,
}: {
  lines: readonly TrialBalanceLine[];
}) {
  if (lines.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
        Nothing has been posted in any currency yet, so there is nothing to
        total.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full min-w-[36rem] border-collapse text-sm">
        <thead className="bg-muted/40">
          <tr>
            <th scope="col" className={HEAD}>
              Currency
            </th>
            <th scope="col" className={cn(HEAD, 'text-right')}>
              Debits
            </th>
            <th scope="col" className={cn(HEAD, 'text-right')}>
              Credits
            </th>
            <th scope="col" className={cn(HEAD, 'text-right')}>
              Difference
            </th>
            <th scope="col" className={HEAD}>
              Verdict
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr
              key={line.currency}
              className={cn(
                'border-t border-border/60',
                !line.balanced && 'break-pulse',
              )}
            >
              <th
                scope="row"
                className="px-4 py-3 text-left font-mono text-xs font-medium"
              >
                {line.currency}
              </th>
              <td className="px-4 py-3 text-right">
                <Money
                  amount={line.debits}
                  size="sm"
                  animateChanges={false}
                />
              </td>
              <td className="px-4 py-3 text-right">
                <Money
                  amount={line.credits}
                  size="sm"
                  animateChanges={false}
                />
              </td>
              <td className="px-4 py-3 text-right">
                <Money
                  amount={line.difference}
                  size="sm"
                  tone={line.balanced ? 'muted' : 'break'}
                  animateChanges={false}
                />
              </td>
              <td className="px-4 py-3">
                <Badge variant={line.balanced ? 'credit' : 'danger'}>
                  {line.balanced ? 'Balanced' : 'Out'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
