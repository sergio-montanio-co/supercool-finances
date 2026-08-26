import { AnimatePresence, motion } from 'motion/react';
import { CopyCheck, TriangleAlert } from 'lucide-react';

import { Badge } from '@/components/atoms/ui/badge';
import { Button } from '@/components/atoms/ui/button';
import { RefusalCard } from '@/components/molecules/refusal-card';
import { ReplayResponseCard } from '@/components/molecules/replay-response-card';
import {
  useSameKeyConflict,
  useSendTwice,
  type ReplayRun,
} from '@/features/transfers/replay';
import { uuidv4 } from '@/lib/api/uuid';
import type { Balances, TransferInput } from '@/lib/api/types';
import { orderedBalances } from '@/lib/balances';
import { accountById } from '@/lib/directory';
import { addOneUnit } from '@/lib/minor-units';
import { formatExact } from '@/lib/money-format';
import { durations, easings } from '@/lib/motion';

export interface IdempotencyDemoProps {
  // Null while the form does not describe a sendable transfer.
  input: TransferInput | null;
  scale: number;
  disabled?: boolean;
  // These controls move real money. The console holds a receipt of its own
  // that this invalidates, so it is told rather than left to contradict us.
  onPosted?: () => void;
}

function sameBalances(a: Balances, b: Balances): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
}

export function IdempotencyDemo({
  input,
  scale,
  disabled = false,
  onPosted,
}: IdempotencyDemoProps) {
  const sendTwice = useSendTwice();
  const conflict = useSameKeyConflict();

  const run = sendTwice.data ?? null;
  // The payload the key was actually spent on, not whatever the form says now.
  // "Same key, different payload" only means anything against the original.
  const spentInput = sendTwice.variables?.input ?? null;
  const busy = sendTwice.isPending || conflict.isPending;

  const conflictAmount =
    spentInput === null ? null : addOneUnit(spentInput.amount.amount, scale);

  const onSendTwice = (): void => {
    if (!input) return;
    conflict.reset();
    onPosted?.();
    // A fresh key per press: this control demonstrates a replay, and a replay
    // needs a key that has not been spent on some earlier amount.
    sendTwice.mutate({ input, idempotencyKey: uuidv4() });
  };

  const onConflict = (): void => {
    if (!run || !spentInput || conflictAmount === null) return;
    conflict.mutate({
      idempotencyKey: run.idempotencyKey,
      input: {
        ...spentInput,
        amount: { ...spentInput.amount, amount: conflictAmount },
      },
    });
  };

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-border bg-card p-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold tracking-tight">
          Idempotency, twice
        </h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          A client that times out does not know whether the money moved. The
          only safe thing it can do is send the request again — so the ledger
          has to be able to tell a retry from a second transfer. It does that
          with the <code className="font-mono text-xs">Idempotency-Key</code>{' '}
          header: the first request is recorded against the key, and every
          later request under the same key is answered from that record.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={onSendTwice}
          disabled={disabled || busy || input === null}
        >
          {sendTwice.isPending ? 'Sending…' : 'Send the same request twice'}
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={onConflict}
          disabled={busy || run === null}
          title={
            run === null
              ? 'Send twice first — this control reuses that exact key'
              : undefined
          }
        >
          {conflict.isPending
            ? 'Sending…'
            : 'Reuse that key with a changed amount'}
        </Button>

        {run ? (
          <Badge variant="outline" className="font-mono text-[11px]">
            key {run.idempotencyKey}
          </Badge>
        ) : null}
      </div>

      {input === null ? (
        <p className="text-sm text-muted-foreground">
          Fill in the transfer above first. This runs that request, unchanged.
        </p>
      ) : null}

      <AnimatePresence mode="wait">
        {run ? (
          <motion.div
            key={run.idempotencyKey}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: durations.fast, ease: easings.out }}
            className="flex flex-col gap-4"
          >
            <div className="grid gap-4 md:grid-cols-2">
              <ReplayResponseCard ordinal="First" result={run.first} />
              {run.second.outcome === 'answered' ? (
                <ReplayResponseCard
                  ordinal="Second"
                  result={run.second.result}
                  // Late enough that the stamp reads as a reply to the first
                  // card rather than as half of a pair that appeared at once.
                  delay={0.35}
                />
              ) : (
                <RefusalCard
                  problem={run.second.problem}
                  heading="The second request was refused"
                  note="Not what this control is meant to show — under an unchanged payload the ledger should have replayed the first response."
                />
              )}
            </div>

            <ReplayVerdict run={run} />
          </motion.div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {conflict.data ? (
          conflict.data.outcome === 'refused' ? (
            <RefusalCard
              key="conflict"
              problem={conflict.data.problem}
              note={
                <>
                  The key was already spent on{' '}
                  <strong className="font-mono">
                    {formatExact(spentInput?.amount.amount ?? '')}
                  </strong>
                  , and this request asked it to stand for{' '}
                  <strong className="font-mono">
                    {formatExact(conflictAmount ?? '')}
                  </strong>
                  . Replaying the stored response would answer a question that
                  was not asked, so the ledger refuses instead — and nothing
                  moved.
                </>
              }
            />
          ) : (
            <motion.div
              key="conflict-answered"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-break"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                The ledger accepted a changed payload under a spent key. That is
                the bug this control exists to rule out.
              </span>
            </motion.div>
          )
        ) : null}
      </AnimatePresence>
    </section>
  );
}

// The sentence the demo is for. It is computed from the two responses rather
// than written into the markup, so it can only claim what actually came back.
function ReplayVerdict({ run }: { run: ReplayRun }) {
  if (run.second.outcome !== 'answered') return null;

  const second = run.second.result;
  const identical = second.entryId === run.first.entryId;
  const unmoved = sameBalances(run.first.balances, second.balances);

  if (!identical || !unmoved) {
    return (
      <p
        role="alert"
        className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm text-break"
      >
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {identical
            ? 'The two responses share an entry id but report different balances.'
            : 'The two responses carry different entry ids — the second request wrote a second entry.'}
        </span>
      </p>
    );
  }

  return (
    <p className="flex items-start gap-2.5 rounded-md border border-money-500/30 bg-money-500/5 p-4 text-sm">
      <CopyCheck
        className="mt-0.5 size-4 shrink-0 text-money-500"
        aria-hidden="true"
      />
      <span>
        Two POSTs went out. Both responses carry the same entry id{' '}
        <span className="font-mono text-xs">{run.first.entryId}</span>, and{' '}
        {orderedBalances(second.balances)
          .map(
            ([accountId, balance]) =>
              `${accountById(accountId)?.label ?? accountId} reads ${formatExact(balance)}`,
          )
          .join(' and ')}{' '}
        in both. The ledger wrote one entry and the balance moved once.
      </span>
    </p>
  );
}
