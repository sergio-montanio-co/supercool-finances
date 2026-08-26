import { AnimatePresence } from 'motion/react';
import { useEffect, useState } from 'react';

import { useAuth } from '@/auth/auth-context';
import { PageHeading } from '@/components/molecules/page-heading';
import { Skeleton } from '@/components/atoms/skeleton';
import { TamperNote } from '@/components/molecules/tamper-note';
import { ChaosControls } from '@/components/organisms/chaos-controls';
import {
  ReconciliationReport,
  ReconciliationReportSkeleton,
} from '@/components/organisms/reconciliation-report';
import { IntegrityVerdict } from '@/components/molecules/integrity-verdict';
import { useReconciliation } from '@/features/reconciliation/queries';
import type { TamperResult } from '@/lib/api/types';
import { SPOTLIGHT_MS } from '@/lib/motion';

export function IntegrityPage() {
  const { identity } = useAuth();
  const { data, isPending, isError, error, isFetching, refetch, dataUpdatedAt } =
    useReconciliation();

  const [tampered, setTampered] = useState<TamperResult | null>(null);
  const [spotlight, setSpotlight] = useState<string | null>(null);

  // Restarted whenever a fresh report lands, so the ring is still on the row
  // when the refetch the tamper triggered finally answers.
  useEffect(() => {
    if (spotlight === null) return;
    const timer = setTimeout(() => {
      setSpotlight(null);
    }, SPOTLIGHT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [dataUpdatedAt, spotlight]);

  const onTampered = (result: TamperResult): void => {
    setTampered(result);
    setSpotlight(result.target);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title="Integrity"
        description="Three independent checks over the whole book, re-derived on every read
        rather than cached: the trial balance, every stored balance against the
        postings behind it, and the hash chain from the genesis hash forward.
        They fail for different reasons, which is why they are separate."
      />

      {isPending ? (
        <Skeleton className="h-28 w-full" />
      ) : isError ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 p-5 text-sm text-break"
        >
          The reconciliation report could not be read: {error.message}
        </p>
      ) : (
        <IntegrityVerdict
          status={data.status}
          breakCount={data.breakCount}
          entriesVerified={data.chain.entriesVerified}
          checkedAt={dataUpdatedAt}
          isFetching={isFetching}
          onRecheck={() => {
            void refetch();
          }}
        />
      )}

      <ChaosControls
        accounts={identity?.accounts ?? []}
        onTampered={onTampered}
      />

      <AnimatePresence>
        {tampered ? (
          <TamperNote
            key={`${tampered.kind}:${tampered.target}`}
            result={tampered}
            onDismiss={() => {
              setTampered(null);
            }}
          />
        ) : null}
      </AnimatePresence>

      {isPending ? (
        <ReconciliationReportSkeleton />
      ) : isError ? null : (
        <ReconciliationReport report={data} spotlight={spotlight} />
      )}
    </div>
  );
}
