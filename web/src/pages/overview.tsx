import { Link } from 'react-router';

import { AccountId } from '@/components/atoms/account-id';
import { Badge } from '@/components/atoms/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/atoms/ui/card';
import { useAuth } from '@/auth/auth-context';

export function OverviewPage() {
  const { identity } = useAuth();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Signed in as {identity?.name ?? 'unknown'}
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Balances and statements under{' '}
          <Link className="underline" to="/accounts">Accounts</Link>, money in
          and out at the{' '}
          <Link className="underline" to="/cash-desk">cash desk</Link>,{' '}
          <Link className="underline" to="/transfer">transfers</Link> with a
          retry you can watch be refused a second time, and{' '}
          <Link className="underline" to="/exchange">exchange</Link> at a rate
          that is honoured once. When you stop believing any of it,{' '}
          <Link className="underline" to="/integrity">Integrity</Link> re-derives
          the whole book and lets you break it on purpose.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Your accounts</CardTitle>
          <CardDescription>
            From the seeded directory. The API has no route that lists accounts
            — enumerating them is not something a customer token should be able
            to do.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {identity?.accounts.map((account) => (
            <Link
              key={account.id}
              to={`/accounts/${encodeURIComponent(account.id)}`}
              className="flex items-center gap-3 rounded-md border border-border px-3 py-2 transition-colors hover:border-money-500/50 hover:bg-accent"
            >
              <Badge variant="outline">{account.currency}</Badge>
              <span className="text-sm">{account.label}</span>
              <AccountId id={account.id} className="ml-auto" showCopy={false} />
            </Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
