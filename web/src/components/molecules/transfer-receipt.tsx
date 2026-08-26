import { motion } from 'motion/react';
import { Link } from 'react-router';

import { EntryId } from '@/components/atoms/entry-id';
import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import { Button } from '@/components/atoms/ui/button';
import type { TransferResult } from '@/lib/api/types';
import { formatDay, formatTime } from '@/lib/date-format';
import type { DemoAccount } from '@/lib/directory';
import { springs } from '@/lib/motion';

export interface TransferReceiptProps {
  result: TransferResult;
  from: DemoAccount;
  to: DemoAccount;
  // The signed-in identity's own accounts.
  owned: readonly DemoAccount[];
}

export function TransferReceipt({
  result,
  from,
  to,
  owned,
}: TransferReceiptProps) {
  const legs = [from, to];
  // Both legs are reported — the entry touched both — but only ours can be
  // opened. The ownership guard refuses the counterparty's, so linking to it
  // would be offering a door that answers 403.
  const mine = new Set(owned.map((account) => account.id));
  const readable = legs.filter((account) => mine.has(account.id));

  return (
    <motion.div
      data-testid="transfer-receipt"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.gentle}
      className="flex flex-col gap-4 rounded-lg border border-money-500/30 bg-money-500/5 p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Posted</span>
        {result.replayed ? (
          <Badge variant="pending">Replayed — no second entry</Badge>
        ) : (
          <Badge variant="credit">New entry</Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {formatDay(result.postedAt)} · {formatTime(result.postedAt)}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          Entry
        </span>
        <EntryId id={result.entryId} />
      </div>

      <dl className="grid gap-4 sm:grid-cols-2">
        {legs.map((account) => {
          // Every account the entry touched is named in the response. If one
          // of ours is missing, the entry did not move what we asked it to.
          const balance = result.balances[account.id];
          return (
            <div key={account.id} className="flex flex-col gap-1">
              <dt className="truncate text-xs uppercase tracking-wide text-muted-foreground">
                {account.label}
              </dt>
              <dd>
                {balance === undefined ? (
                  <span className="text-sm text-break">
                    Not reported by the ledger.
                  </span>
                ) : (
                  <Money
                    amount={balance}
                    currency={account.currency}
                    size="lg"
                  />
                )}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="flex flex-wrap gap-2">
        {readable.map((account) => (
          <Button key={account.id} asChild variant="outline" size="sm">
            <Link to={`/accounts/${encodeURIComponent(account.id)}`}>
              {account.label} statement
            </Link>
          </Button>
        ))}
      </div>
    </motion.div>
  );
}
