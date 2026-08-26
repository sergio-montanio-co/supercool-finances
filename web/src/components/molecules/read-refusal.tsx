import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';

import { AccountId } from '@/components/atoms/account-id';
import { Button } from '@/components/atoms/ui/button';
import type { Refusal } from '@/lib/balance-refusal';

export interface ReadRefusalProps {
  accountId: string;
  refusal: Refusal;
}

export function ReadRefusal({ accountId, refusal }: ReadRefusalProps) {
  return (
    <div
      data-testid="read-refusal"
      className="flex flex-col items-start gap-4 rounded-lg border border-warn/40 bg-warn/5 p-6"
    >
      <div className="flex items-center gap-2">
        <ShieldAlert className="size-5 text-warn" aria-hidden="true" />
        <h2 className="text-sm font-semibold">{refusal.headline}</h2>
      </div>

      <div className="flex flex-col gap-2 text-sm text-muted-foreground">
        <AccountId id={accountId} showCopy={false} />
        <p>{refusal.detail}</p>
      </div>

      <Button asChild variant="outline" size="sm">
        <Link to="/accounts">Back to your accounts</Link>
      </Button>
    </div>
  );
}
