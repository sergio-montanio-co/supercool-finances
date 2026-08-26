import { animate, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

import { decimalPlaces, formatExact, zeroLike } from '@/lib/money-format';
import { fromMinorUnits, toMinorUnits } from '@/lib/minor-units';
import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';

export type MoneyTone = 'neutral' | 'credit' | 'debit' | 'break' | 'muted';

const toneClass: Record<MoneyTone, string> = {
  neutral: '',
  credit: 'text-credit',
  debit: 'text-debit',
  break: 'text-break',
  muted: 'text-muted-foreground',
};

const sizeClass = {
  sm: 'text-sm',
  md: 'text-base',
  lg: 'text-2xl',
  xl: 'text-4xl',
} as const;

export interface MoneyProps {
  // The exact decimal string from the API. Never a number.
  amount: string;
  currency?: string;
  tone?: MoneyTone;
  size?: keyof typeof sizeClass;
  // Rendered before the digits, e.g. '+' on a credit line.
  prefix?: string;
  // Group the integer part with thousands separators. Digits are unchanged.
  group?: boolean;
  animateChanges?: boolean;
  // Count up from zero on first paint, not only when the figure changes.
  rollUpOnMount?: boolean;
  className?: string;
}

// The only component allowed to render money. The roll-up tweens a unitless
// 0..1 progress and interpolates in integer minor units, so no frame is ever a
// float — not even a transient one — and it settles on the exact API string.
export function Money({
  amount,
  currency,
  tone = 'neutral',
  size = 'md',
  prefix,
  group = true,
  animateChanges = true,
  rollUpOnMount = false,
  className,
}: MoneyProps) {
  const reducedMotion = useReducedMotion();
  // Starting the ref below the target is what makes the mount roll up: the
  // effect sees a change and animates, exactly as it does for a later one.
  const start = rollUpOnMount ? zeroLike(amount) : amount;
  const [display, setDisplay] = useState(() => formatExact(start, group));
  const previous = useRef(start);

  useEffect(() => {
    if (previous.current === amount) return;

    const places = decimalPlaces(amount);
    const from = toMinorUnits(previous.current, places);
    const to = toMinorUnits(amount, places);
    previous.current = amount;

    const skip =
      !animateChanges || reducedMotion === true || from === null || to === null;

    if (skip) {
      setDisplay(formatExact(amount, group));
      return;
    }

    const span = to - from;
    // Progress is unitless; the figure it lands on is integer arithmetic.
    const controls = animate(0, 1, {
      ...springs.rollUp,
      onUpdate: (progress) => {
        const step = (span * BigInt(Math.round(progress * 10_000))) / 10_000n;
        setDisplay(formatExact(fromMinorUnits(from + step, places), group));
      },
      onComplete: () => {
        setDisplay(formatExact(amount, group));
      },
    });

    return () => {
      controls.stop();
      setDisplay(formatExact(amount, group));
    };
  }, [amount, animateChanges, group, reducedMotion]);

  return (
    <span
      data-slot="money"
      aria-label={currency ? `${amount} ${currency}` : amount}
      title={currency ? `${amount} ${currency}` : amount}
      className={cn(
        'money-figure inline-flex items-baseline gap-1 font-medium',
        sizeClass[size],
        toneClass[tone],
        className,
      )}
    >
      <span aria-hidden="true">
        {prefix}
        {display}
      </span>
      {currency ? (
        <span
          aria-hidden="true"
          className="text-[0.7em] font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {currency}
        </span>
      ) : null}
    </span>
  );
}
