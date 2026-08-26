import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';

import type { Direction } from '@/lib/api/types';
import { cn } from '@/lib/utils';

const MARKS = {
  CREDIT: {
    label: 'Credit',
    hint: 'Into this account',
    Icon: ArrowDownLeft,
    className: 'bg-money-500/15 text-credit',
  },
  DEBIT: {
    label: 'Debit',
    hint: 'Out of this account',
    Icon: ArrowUpRight,
    className: 'bg-muted text-debit',
  },
} as const satisfies Record<Direction, unknown>;

// A ledger names the side, it does not sign the number: the same posting is a
// debit here and a credit on the counterparty, and "-100" would hide that.
export function DirectionMark({
  direction,
  className,
}: {
  direction: Direction;
  className?: string;
}) {
  const { label, hint, Icon, className: tone } = MARKS[direction];

  return (
    <span
      title={hint}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold uppercase tracking-wide',
        tone,
        className,
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}
