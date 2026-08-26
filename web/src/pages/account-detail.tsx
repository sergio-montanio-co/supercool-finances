import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { useAuth } from '@/auth/auth-context';

import { AccountId } from '@/components/atoms/account-id';
import { Money } from '@/components/atoms/money';
import { Skeleton } from '@/components/atoms/skeleton';
import { Badge } from '@/components/atoms/ui/badge';
import { Button } from '@/components/atoms/ui/button';
import { ReadRefusal } from '@/components/molecules/read-refusal';
import { StatementTable } from '@/components/organisms/statement-table';
import { useBalance } from '@/features/accounts/queries';
import { readRefusal } from '@/lib/balance-refusal';
import { labelForAccount } from '@/lib/directory';

export function AccountDetailPage() {
  const { accountId = '' } = useParams();
  const { identity } = useAuth();
  const { data, isPending, isError, error } = useBalance(accountId);

  const owned = new Set((identity?.accounts ?? []).map((a) => a.id));
  // The guard already answered. Rendering the statement too would only print
  // the same refusal a second time.
  const refusal = isError ? readRefusal(error, accountId, owned) : null;

  if (refusal) {
    return (
      <div className="flex flex-col gap-6">
        <Button asChild variant="ghost" size="sm" className="self-start px-2">
          <Link to="/accounts">
            <ArrowLeft className="size-4" aria-hidden="true" />
            All accounts
          </Link>
        </Button>
        <ReadRefusal accountId={accountId} refusal={refusal} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-5">
        <Button asChild variant="ghost" size="sm" className="self-start px-2">
          <Link to="/accounts">
            <ArrowLeft className="size-4" aria-hidden="true" />
            All accounts
          </Link>
        </Button>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {labelForAccount(accountId)}
              </h1>
              {data ? <Badge variant="outline">{data.currency}</Badge> : null}
            </div>

            {isPending ? (
              <Skeleton className="h-11 w-56" />
            ) : isError ? (
              <p className="text-sm text-break">
                {error.message}
              </p>
            ) : (
              <Money
                amount={data.balance}
                currency={data.currency}
                size="xl"
                rollUpOnMount
              />
            )}

            <AccountId id={accountId} />
          </div>

          <Button asChild variant="outline">
            <Link to="/cash-desk">Cash desk</Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold">Statement</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            One line per posting against this account, newest first, in the
            order the ledger returned them. An entry that touches this account
            twice appears twice — that is the double entry, not a duplicate.
          </p>
        </div>
        <StatementTable accountId={accountId} />
      </div>
    </div>
  );
}
