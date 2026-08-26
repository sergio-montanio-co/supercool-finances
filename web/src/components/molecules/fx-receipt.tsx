import { ArrowRight } from 'lucide-react';
import { motion } from 'motion/react';

import { EntryId } from '@/components/atoms/entry-id';
import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import type { FxTransferResult } from '@/lib/api/types';
import { orderedBalances } from '@/lib/balances';
import { formatDay, formatTime } from '@/lib/date-format';
import { accountById } from '@/lib/directory';
import { formatExact } from '@/lib/money-format';
import { springs } from '@/lib/motion';

export interface FxReceiptProps {
  result: FxTransferResult;
  // The locally computed estimate this confirm was made against, if there was
  // one. Shown only when it disagrees with what the ledger returned.
  estimate?: string | null;
}

export function FxReceipt({ result, estimate }: FxReceiptProps) {
  const drifted =
    estimate !== null && estimate !== undefined && estimate !== result.received.amount;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.gentle}
      className="flex flex-col gap-5 rounded-lg border border-money-500/30 bg-money-500/5 p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Exchanged</span>
        {result.replayed ? (
          <Badge variant="pending">Replayed — no second entry</Badge>
        ) : (
          <Badge variant="credit">New entry</Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {formatDay(result.postedAt)} · {formatTime(result.postedAt)}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            Sent
          </span>
          <Money
            amount={result.sent.amount}
            currency={result.sent.currency}
            size="lg"
          />
        </div>

        <ArrowRight
          className="mt-5 size-5 shrink-0 text-muted-foreground"
          aria-hidden="true"
        />

        <div className="flex flex-col gap-1">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            Received
          </span>
          <Money
            amount={result.received.amount}
            currency={result.received.currency}
            size="lg"
            tone="credit"
          />
        </div>

        <div className="ml-auto flex flex-col gap-1">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            Applied rate
          </span>
          <span className="money-figure font-mono text-sm">
            {formatExact(result.rate)}
          </span>
        </div>
      </div>

      {drifted ? (
        <p className="rounded-md border border-warn/40 bg-warn/5 p-3 text-sm">
          The estimate said {formatExact(estimate)} {result.received.currency}.
          The ledger settled {formatExact(result.received.amount)}{' '}
          {result.received.currency} — that is the number that counts.
        </p>
      ) : null}

      <dl className="grid gap-4 sm:grid-cols-2">
        {orderedBalances(result.balances).map(([accountId, balance]) => (
          <div key={accountId} className="flex flex-col gap-1">
            <dt className="truncate text-xs uppercase tracking-wide text-muted-foreground">
              {accountById(accountId)?.label ?? accountId}
            </dt>
            <dd>
              <Money
                amount={balance}
                currency={accountById(accountId)?.currency}
                size="lg"
              />
            </dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <div className="flex flex-col gap-1">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            Entry
          </span>
          <EntryId id={result.entryId} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            Quote, now spent
          </span>
          <span className="break-all font-mono text-xs text-muted-foreground line-through decoration-muted-foreground/60">
            {result.quoteId}
          </span>
        </div>
      </div>
    </motion.div>
  );
}
