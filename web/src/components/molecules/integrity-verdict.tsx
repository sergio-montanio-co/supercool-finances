import { RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAnimate, useReducedMotion } from 'motion/react';
import { useEffect, useRef } from 'react';

import { Button } from '@/components/atoms/ui/button';
import type { Reconciliation } from '@/lib/api/types';
import { formatTime } from '@/lib/date-format';
import { verdictFlip, verdictFlipTransition } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface IntegrityVerdictProps {
  status: Reconciliation['status'];
  breakCount: number;
  entriesVerified: number;
  // When this report was read, not when it was rendered.
  checkedAt: number;
  isFetching: boolean;
  onRecheck: () => void;
}

const VERDICTS = {
  BALANCED: {
    Icon: ShieldCheck,
    headline: 'Balanced',
    // `--credit` is money-700 in light and money-300 in dark: the palette's
    // green, at whichever end of it stays readable on the page behind it.
    tone: 'border-money-500/40 bg-money-500/5 text-credit',
    claim:
      'Every currency nets to zero, every stored balance matches the postings behind it, and the hash chain verifies end to end.',
  },
  BREAKS_FOUND: {
    Icon: ShieldAlert,
    headline: 'Breaks found',
    tone: 'border-destructive/50 bg-destructive/5 text-break',
    claim:
      'The book disagrees with itself. Every break is listed below with the check that caught it.',
  },
} as const;

export function IntegrityVerdict({
  status,
  breakCount,
  entriesVerified,
  checkedAt,
  isFetching,
  onRecheck,
}: IntegrityVerdictProps) {
  const [scope, animate] = useAnimate<HTMLDivElement>();
  const reducedMotion = useReducedMotion();
  const previous = useRef<Reconciliation['status'] | null>(null);

  const { Icon, headline, tone, claim } = VERDICTS[status];

  useEffect(() => {
    const changed = previous.current !== null && previous.current !== status;
    previous.current = status;

    // Imperative animations do not read `<MotionConfig reducedMotion>`, so the
    // preference is checked here rather than assumed.
    if (!changed || reducedMotion === true || !scope.current) return;

    void animate(scope.current, verdictFlip, verdictFlipTransition);
  }, [animate, reducedMotion, scope, status]);

  return (
    // The perspective lives on the wrapper: a card that flips on its X axis
    // without one rotates flat and reads as a squash rather than a turn.
    <div style={{ perspective: '1200px' }}>
      <div
        ref={scope}
        role="status"
        aria-live="polite"
        className={cn(
          'flex flex-wrap items-center gap-4 rounded-lg border p-5',
          tone,
        )}
      >
        <Icon className="size-8 shrink-0" aria-hidden="true" />

        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold tracking-tight">{headline}</p>
          <p className="mt-1 max-w-2xl text-sm text-foreground/80">{claim}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            {breakCount === 0
              ? `${String(entriesVerified)} entries verified`
              : `${String(breakCount)} ${breakCount === 1 ? 'break' : 'breaks'} across ${String(entriesVerified)} verified entries`}
            {' · read at '}
            <span className="font-mono">
              {formatTime(new Date(checkedAt).toISOString())}
            </span>
          </p>
        </div>

        <Button
          variant="outline"
          className="text-foreground"
          onClick={onRecheck}
          disabled={isFetching}
        >
          <RefreshCw
            className={cn('size-4', isFetching && 'motion-safe:animate-spin')}
            aria-hidden="true"
          />
          {isFetching ? 'Reading the book…' : 'Re-run the check'}
        </Button>
      </div>
    </div>
  );
}
