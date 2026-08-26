import { CornerDownRight, Undo2 } from 'lucide-react';
import { motion } from 'motion/react';

import { DirectionMark } from '@/components/atoms/direction-mark';
import { Money } from '@/components/atoms/money';
import { Badge } from '@/components/atoms/ui/badge';
import { Button } from '@/components/atoms/ui/button';
import type { StatementLine } from '@/lib/api/types';
import { formatDay, formatTime } from '@/lib/date-format';
import { labelForAccount } from '@/lib/directory';
import { FLASH_SECONDS, springs, statementRow } from '@/lib/motion';
import { cn } from '@/lib/utils';

// Shared by the header and every row, so the two cannot drift apart.
export const STATEMENT_COLUMNS =
  'grid grid-cols-[9.5rem_8rem_7.5rem_minmax(7rem,1fr)_minmax(10rem,1.4fr)_minmax(7rem,1fr)_8.5rem] items-center gap-4 px-4';

export interface StatementRowProps {
  line: StatementLine;
  // Arrived after the list was already on screen; tint it briefly.
  arrived: boolean;
  // A compensating entry has undone this one. It stays on the statement.
  reversed?: boolean;
  // This row *is* the compensating entry, shown under what it undoes.
  reverses?: string;
  onReverse?: () => void;
  reversePending?: boolean;
}

export function StatementRow({
  line,
  arrived,
  reversed = false,
  reverses,
  onReverse,
  reversePending = false,
}: StatementRowProps) {
  const credit = line.direction === 'CREDIT';

  return (
    <motion.div
      layout
      role="row"
      variants={statementRow}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={springs.gentle}
      className={cn(
        STATEMENT_COLUMNS,
        'relative overflow-hidden rounded-md border-b border-border/60 py-3 text-sm last:border-b-0',
        // The original is never edited and never removed — the ledger only
        // knows how to append — so it is struck, not deleted.
        reversed && 'line-through decoration-break/70 decoration-1',
        reverses && 'border-l-2 border-l-money-500/50 bg-money-500/[0.04]',
      )}
    >
      {arrived ? (
        <motion.span
          aria-hidden="true"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: FLASH_SECONDS, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 bg-money-300/40"
        />
      ) : null}

      <div role="cell" className="relative flex flex-col">
        <span className="flex items-center gap-1.5">
          {reverses ? (
            <CornerDownRight
              className="size-3.5 shrink-0 text-money-500"
              aria-hidden="true"
            />
          ) : null}
          {formatDay(line.occurredAt)}
        </span>
        <span
          className="font-mono text-xs text-muted-foreground"
          title={line.occurredAt}
        >
          {formatTime(line.occurredAt)}
        </span>
      </div>

      <div role="cell" className="relative min-w-0 text-muted-foreground">
        <span className="block truncate">
          {line.type.replace(/_/g, ' ').toLowerCase()}
        </span>
        {reverses ? (
          <span
            className="block truncate font-mono text-[11px] no-underline"
            title={`reverses entry ${reverses}`}
          >
            reverses {reverses.slice(0, 8)}…
          </span>
        ) : null}
        {reversed ? (
          <Badge variant="danger" className="mt-1 no-underline">
            Reversed
          </Badge>
        ) : null}
      </div>

      <div role="cell" className="relative no-underline">
        <DirectionMark direction={line.direction} />
      </div>

      <div role="cell" className="relative justify-self-end">
        <Money
          amount={line.amount}
          currency={line.currency}
          tone={credit ? 'credit' : 'neutral'}
          animateChanges={false}
        />
      </div>

      <div role="cell" className="relative flex flex-col gap-0.5">
        {line.counterparties.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          line.counterparties.map((counterparty) => (
            <span
              key={counterparty}
              title={counterparty}
              className="truncate text-xs"
            >
              {labelForAccount(counterparty)}
            </span>
          ))
        )}
      </div>

      <div
        role="cell"
        className="relative truncate text-xs text-muted-foreground"
        title={line.reference}
      >
        {line.reference ?? '—'}
      </div>

      <div role="cell" className="relative justify-self-end no-underline">
        {onReverse ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={onReverse}
            disabled={reversePending}
            // Still offered on an entry that has already been reversed: the
            // ledger refusing a second time is worth seeing, and hiding the
            // control would be the UI asserting what only the API can answer.
            aria-label={
              reversed
                ? `Reverse entry ${line.entryId} again`
                : `Reverse entry ${line.entryId}`
            }
          >
            <Undo2 className="size-3.5" aria-hidden="true" />
            {reversed ? 'Again' : 'Reverse'}
          </Button>
        ) : null}
      </div>
    </motion.div>
  );
}
