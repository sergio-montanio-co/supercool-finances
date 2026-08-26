import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

import { AccountId } from '@/components/atoms/account-id';
import { Money } from '@/components/atoms/money';
import { Skeleton } from '@/components/atoms/skeleton';
import { Badge } from '@/components/atoms/ui/badge';
import { Card } from '@/components/atoms/ui/card';
import { useBalance } from '@/features/accounts/queries';
import { readRefusal } from '@/lib/balance-refusal';
import type { DemoAccount } from '@/lib/directory';

export interface AccountCardProps {
  account: DemoAccount;
  // The signed-in identity's ids, which is what separates "not yours" from
  // "not there" once the guard has answered 403 to both.
  ownedIds: ReadonlySet<string>;
}

export function AccountCard({ account, ownedIds }: AccountCardProps) {
  const { data, isPending, isError, error } = useBalance(account.id);
  const refusal = isError ? readRefusal(error, account.id, ownedIds) : null;

  return (
    <Card className="group relative overflow-hidden transition-colors hover:border-money-500/50">
      <Link
        to={`/accounts/${encodeURIComponent(account.id)}`}
        className="flex flex-col gap-4 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center gap-2">
          <Badge variant="outline">{account.currency}</Badge>
          <span className="truncate text-sm font-medium">{account.label}</span>
          <ChevronRight
            className="ml-auto size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </div>

        {refusal ? (
          <div className="flex flex-col gap-1" data-testid="balance-refusal">
            <p className="text-sm font-medium text-break">
              {refusal.headline}
            </p>
            <p className="text-xs text-muted-foreground">{refusal.detail}</p>
          </div>
        ) : isPending || !data ? (
          <Skeleton className="h-9 w-40" />
        ) : (
          <Money
            amount={data.balance}
            currency={data.currency}
            size="lg"
            rollUpOnMount
          />
        )}

        <AccountId id={account.id} showCopy={false} />
      </Link>
    </Card>
  );
}
