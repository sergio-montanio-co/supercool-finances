import { motion } from 'motion/react';
import { Link } from 'react-router';

import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import { Button } from '@/components/atoms/ui/button';
import { useCopy } from '@/lib/use-copy';
import type { CashMovementResult, Currency } from '@/lib/api/types';
import { formatDay, formatTime } from '@/lib/date-format';
import { springs } from '@/lib/motion';

export interface MovementReceiptProps {
  result: CashMovementResult;
  accountId: string;
  currency: Currency;
}

export function MovementReceipt({
  result,
  accountId,
  currency,
}: MovementReceiptProps) {
  const { copied, copy } = useCopy();

  // `replayed` is the idempotency key doing its job: the same submit reached
  // the ledger twice and the ledger still wrote one entry.
  const replayed = result.replayed;

  return (
    <motion.div
      data-testid="movement-receipt"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.gentle}
      className="flex flex-col gap-4 rounded-lg border border-money-500/30 bg-money-500/5 p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Posted</span>
        {replayed ? (
          <Badge variant="pending">Replayed — no second entry</Badge>
        ) : (
          <Badge variant="credit">New entry</Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {formatDay(result.postedAt)} · {formatTime(result.postedAt)}
        </span>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">
            Entry
          </dt>
          <dd>
            <button
              type="button"
              onClick={() => {
                copy(result.entryId);
              }}
              className="break-all text-left font-mono text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Copy entry id ${result.entryId}`}
            >
              {result.entryId}
              {copied ? <span className="ml-2 text-credit">copied</span> : null}
            </button>
          </dd>
        </div>

        <div className="flex flex-col gap-1">
          <dt className="text-xs uppercase tracking-wide text-muted-foreground">
            New balance
          </dt>
          <dd>
            <Money amount={result.balance} currency={currency} size="lg" />
          </dd>
        </div>
      </dl>

      <Button asChild variant="outline" size="sm" className="self-start">
        <Link to={`/accounts/${encodeURIComponent(accountId)}`}>
          View statement
        </Link>
      </Button>
    </motion.div>
  );
}
