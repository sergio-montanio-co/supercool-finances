import { useReducedMotion } from 'motion/react';

import type { QuoteLife, QuoteUrgency } from '@/lib/quote-clock';
import { cn } from '@/lib/utils';

const strokeByUrgency: Record<QuoteUrgency, string> = {
  calm: 'stroke-money-500',
  warn: 'stroke-warn',
  danger: 'stroke-danger',
  expired: 'stroke-muted-foreground',
};

const textByUrgency: Record<QuoteUrgency, string> = {
  calm: 'text-money-500',
  warn: 'text-warn',
  danger: 'text-danger',
  expired: 'text-muted-foreground',
};

export interface CountdownRingProps {
  life: QuoteLife;
  size?: number;
  className?: string;
}

// The arc is drawn from `life.fraction`, which is two timestamps and a clock.
// This component owns no state and counts nothing.
export function CountdownRing({
  life,
  size = 72,
  className,
}: CountdownRingProps) {
  const reducedMotion = useReducedMotion();
  const label = life.expired
    ? 'Quote expired'
    : `${String(life.secondsRemaining)} seconds left on this quote`;

  const numeral = (
    <span
      className={cn(
        'money-figure font-mono font-semibold tabular-nums',
        textByUrgency[life.urgency],
      )}
    >
      {life.expired ? '0' : life.secondsRemaining}
      <span className="text-[0.7em] font-normal">s</span>
    </span>
  );

  // A ring that snaps between positions is worse than no ring, so reduced
  // motion gets the number on its own rather than a stuttering arc.
  if (reducedMotion === true) {
    return (
      <span
        role="timer"
        aria-label={label}
        className={cn(
          'inline-flex items-baseline rounded-md border border-border px-2.5 py-1 text-lg',
          className,
        )}
      >
        {numeral}
      </span>
    );
  }

  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <span
      role="timer"
      aria-label={label}
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox={`0 0 ${String(size)} ${String(size)}`}
        // Drains from twelve o'clock rather than from three.
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          className="stroke-border"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - life.fraction)}
          className={cn(
            'transition-[stroke] duration-500',
            strokeByUrgency[life.urgency],
          )}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-base">
        {numeral}
      </span>
    </span>
  );
}
