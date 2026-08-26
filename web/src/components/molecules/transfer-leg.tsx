import type { ReactNode } from 'react';

import { AccountId } from '@/components/atoms/account-id';
import { Money } from '@/components/atoms/money';
import { Skeleton } from '@/components/atoms/skeleton';
import { Badge } from '@/components/atoms/ui/badge';
import { Card } from '@/components/atoms/ui/card';
import type { DemoAccount } from '@/lib/directory';
import { cn } from '@/lib/utils';

export interface TransferLegProps {
  role: 'From' | 'To';
  account: DemoAccount;
  // The figure to show, if there is one. The console holds this at its
  // pre-transfer value for the length of the flight, so the balance changes as
  // the amount lands rather than a beat before it. Often absent on the "To"
  // leg: a counterparty's balance is not the caller's to read, and the card
  // says nothing about that — it is the account until the entry reports one.
  balance?: string;
  isPending?: boolean;
  active?: boolean;
  // Where the travelling amount sits while this leg holds it.
  chip?: ReactNode;
}

export function TransferLeg({
  role,
  account,
  balance,
  isPending = false,
  active = false,
  chip,
}: TransferLegProps) {
  return (
    <Card
      className={cn(
        'flex flex-col gap-3 p-5 transition-colors duration-300',
        active && 'border-money-500/50 bg-money-500/5',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {role}
        </span>
        <Badge variant="outline" className="ml-auto">
          {account.currency}
        </Badge>
      </div>

      <span className="truncate text-sm font-medium">{account.label}</span>

      {isPending || balance !== undefined || chip ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          {isPending ? (
            <Skeleton className="h-8 w-36" />
          ) : balance !== undefined ? (
            <Money amount={balance} currency={account.currency} size="lg" />
          ) : null}
          {chip}
        </div>
      ) : null}

      <AccountId id={account.id} showCopy={false} />
    </Card>
  );
}
