import { motion } from 'motion/react';

import { EntryId } from '@/components/atoms/entry-id';
import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import { ReplayStamp } from '@/components/molecules/replay-stamp';
import type { TransferResult } from '@/lib/api/types';
import { orderedBalances } from '@/lib/balances';
import { accountById } from '@/lib/directory';
import { durations, easings } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface ReplayResponseCardProps {
  ordinal: 'First' | 'Second';
  result: TransferResult;
  // Staggers the pair so the second card lands after the first has been read.
  delay?: number;
}

export function ReplayResponseCard({
  ordinal,
  result,
  delay = 0,
}: ReplayResponseCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: durations.normal, ease: easings.out, delay }}
      className={cn(
        'flex flex-col gap-4 rounded-lg border p-5',
        result.replayed
          ? 'border-warn/40 bg-warn/5'
          : 'border-money-500/30 bg-money-500/5',
      )}
    >
      <div className="flex min-h-9 flex-wrap items-center gap-3">
        <span className="text-sm font-semibold">{ordinal} response</span>
        {result.replayed ? (
          <ReplayStamp className="ml-auto" />
        ) : (
          <Badge variant="credit" className="ml-auto">
            New entry
          </Badge>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-muted-foreground">
          Entry
        </span>
        <EntryId id={result.entryId} />
      </div>

      <dl className="flex flex-col gap-2">
        {orderedBalances(result.balances).map(([accountId, balance]) => (
          <div
            key={accountId}
            className="flex items-baseline justify-between gap-3"
          >
            <dt className="truncate text-xs text-muted-foreground">
              {accountById(accountId)?.label ?? accountId}
            </dt>
            <dd>
              <Money
                amount={balance}
                currency={accountById(accountId)?.currency}
                size="sm"
                // The pair is a comparison. A figure that rolls up on one card
                // and not the other invites the eye to read a difference that
                // is not there.
                animateChanges={false}
              />
            </dd>
          </div>
        ))}
      </dl>
    </motion.div>
  );
}
