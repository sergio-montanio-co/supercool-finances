import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';

import { Skeleton } from '@/components/atoms/skeleton';
import { Button } from '@/components/atoms/ui/button';
import { Label } from '@/components/atoms/ui/label';
import { Textarea } from '@/components/atoms/ui/textarea';
import { ConfirmDialog } from '@/components/molecules/confirm-dialog';
import { RefusalCard } from '@/components/molecules/refusal-card';
import {
  STATEMENT_COLUMNS,
  StatementRow,
} from '@/components/molecules/statement-row';
import { useStatementPages } from '@/features/accounts/queries';
import { statementRowKeys, useArrivedRows } from '@/features/accounts/statement';
import { groupReversals } from '@/features/accounts/reversal-grouping';
import { useReverseEntry } from '@/features/transfers/reversal';
import { useIdempotencyKey } from '@/lib/api/idempotency';
import type { StatementLine } from '@/lib/api/types';
import { durations, easings } from '@/lib/motion';
import { useReversalIndex } from '@/lib/reversal-index';
import { cn } from '@/lib/utils';

const HEADERS = [
  'Date',
  'Type',
  'Direction',
  'Amount',
  'Counterparties',
  'Reference',
  'Action',
] as const;

const REASON_MAX = 200;

function SkeletonRows() {
  return (
    <div aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div
          key={index}
          className={cn(
            STATEMENT_COLUMNS,
            'border-b border-border/60 py-3.5 last:border-b-0',
          )}
        >
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-5 w-20 rounded-full" />
          <Skeleton className="h-4 w-16 justify-self-end" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-7 w-20 justify-self-end" />
        </div>
      ))}
    </div>
  );
}

export function StatementTable({ accountId }: { accountId: string }) {
  const {
    data,
    isPending,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useStatementPages(accountId);

  const reversalIndex = useReversalIndex();
  const reverse = useReverseEntry();

  const [target, setTarget] = useState<StatementLine | null>(null);
  const [reason, setReason] = useState('');
  const { key: idempotencyKey, reset: mintKey } = useIdempotencyKey({
    entryId: target?.entryId,
    reason,
  });

  // Flattened in the order the API returned it. There is no client-side sort
  // anywhere in this component: the ledger decides what "newest" means, and a
  // second opinion here would only ever be wrong.
  const lines = useMemo(() => data?.pages.flat() ?? [], [data]);
  const keys = useMemo(() => statementRowKeys(lines), [lines]);
  const arrived = useArrivedRows(keys);
  const groups = useMemo(
    () => groupReversals(lines, keys, reversalIndex),
    [keys, lines, reversalIndex],
  );

  // Which row the last refusal belongs under. A 409 on an entry that is
  // already reversed is the append-only rule answering, so it is rendered
  // beside the row it is about rather than thrown into a toast.
  const refusedEntryId =
    reverse.data?.outcome === 'refused'
      ? (reverse.variables?.entryId ?? null)
      : null;

  const submitReversal = (): void => {
    if (!target || reason.trim().length === 0) return;

    reverse.mutate(
      { entryId: target.entryId, reason: reason.trim(), idempotencyKey },
      {
        onSuccess: (outcome) => {
          if (outcome.outcome === 'answered') mintKey();
          setTarget(null);
          setReason('');
        },
      },
    );
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <div className="min-w-[66rem]">
          <div role="table" aria-label="Statement">
            <div
              role="row"
              className={cn(
                STATEMENT_COLUMNS,
                'border-b border-border bg-muted/40 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground',
              )}
            >
              {HEADERS.map((header) => (
                <div
                  key={header}
                  role="columnheader"
                  className={cn(
                    header === 'Amount' && 'justify-self-end',
                    header === 'Action' && 'justify-self-end',
                  )}
                >
                  {header}
                </div>
              ))}
            </div>

            {isPending ? (
              <SkeletonRows />
            ) : isError ? (
              <p className="px-4 py-10 text-center text-sm text-break">
                The statement could not be read.
              </p>
            ) : lines.length === 0 ? (
              <div className="px-4 py-14 text-center">
                <p className="text-sm font-medium">Nothing posted yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Every line here is a posting against this account. Make a
                  deposit at the cash desk and the first one appears.
                </p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {groups.map((group) => (
                  <motion.div key={group.key} layout>
                    <StatementRow
                      line={group.line}
                      arrived={arrived.has(group.key)}
                      reversed={reversalIndex.byOriginal.has(
                        group.line.entryId,
                      )}
                      reversePending={
                        reverse.isPending &&
                        reverse.variables?.entryId === group.line.entryId
                      }
                      onReverse={() => {
                        reverse.reset();
                        setReason('');
                        setTarget(group.line);
                      }}
                    />

                    {group.compensating.map((compensating) => (
                      <StatementRow
                        key={compensating.key}
                        line={compensating.line}
                        arrived={arrived.has(compensating.key)}
                        reverses={group.line.entryId}
                      />
                    ))}

                    {refusedEntryId === group.line.entryId &&
                    reverse.data?.outcome === 'refused' ? (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{
                          duration: durations.fast,
                          ease: easings.out,
                        }}
                        className="px-4 pb-4"
                      >
                        <RefusalCard
                          problem={reverse.data.problem}
                          heading="The ledger refused a second reversal"
                          note="The compensating entry above already undid this one. Reversing it twice would post the correction twice, so the ledger refuses instead — and the original is still on the statement, where it will stay."
                        />
                      </motion.div>
                    ) : null}
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {hasNextPage ? (
        <Button
          variant="outline"
          className="self-center"
          disabled={isFetchingNextPage}
          onClick={() => {
            void fetchNextPage();
          }}
        >
          {isFetchingNextPage ? 'Loading…' : 'Load older'}
        </Button>
      ) : lines.length > 0 ? (
        <p className="self-center text-xs text-muted-foreground">
          That is the whole account — nothing older exists.
        </p>
      ) : null}

      {target ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setTarget(null);
          }}
          title="Reverse this entry"
          description="The entry is not edited and not removed. A compensating entry is written that undoes it, and both stay on the statement."
          consequence={
            <p className="text-muted-foreground">
              The reason is stored on the compensating entry as its reference,
              and it is sealed into the hash chain along with everything else —
              so whatever is typed here is part of the record.
            </p>
          }
          confirmLabel="Post the reversal"
          pendingLabel="Posting…"
          pending={reverse.isPending}
          confirmDisabled={reason.trim().length === 0}
          onConfirm={submitReversal}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="reversal-reason">Reason</Label>
            <Textarea
              id="reversal-reason"
              value={reason}
              maxLength={REASON_MAX}
              placeholder="duplicate payment"
              onChange={(event) => {
                setReason(event.target.value);
              }}
            />
            <p className="text-xs text-muted-foreground">
              {reason.length}/{REASON_MAX}
            </p>
          </div>
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
