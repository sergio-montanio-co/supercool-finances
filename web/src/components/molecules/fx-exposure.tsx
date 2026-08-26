import { AccountId } from '@/components/atoms/account-id';
import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import type { FxPosition } from '@/lib/api/types';
import { isNegative } from '@/lib/money-format';

export function FxExposure({ position }: { position: readonly FxPosition[] }) {
  if (position.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
        The FX desk holds nothing. No exchange has been settled through it yet.
      </p>
    );
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {position.map((leg) => (
        <li
          key={leg.accountId}
          className="flex flex-col gap-2 rounded-md border border-border bg-background p-4"
        >
          <div className="flex items-center gap-2">
            <Badge variant="outline">{leg.currency}</Badge>
            <span className="text-sm font-medium">
              {isNegative(leg.balance) ? 'Short' : 'Long'} {leg.currency}
            </span>
          </div>
          <Money
            amount={leg.balance}
            currency={leg.currency}
            size="lg"
            tone={isNegative(leg.balance) ? 'debit' : 'credit'}
            animateChanges={false}
          />
          <AccountId id={leg.accountId} showCopy={false} />
        </li>
      ))}
    </ul>
  );
}
