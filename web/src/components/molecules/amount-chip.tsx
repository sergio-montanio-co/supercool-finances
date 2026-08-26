import { motion } from 'motion/react';

import type { Currency } from '@/lib/api/types';
import { formatExact } from '@/lib/money-format';
import { cn } from '@/lib/utils';

export type ChipTone = 'draft' | 'settled';

export interface AmountChipProps {
  // Shared with the chip rendered in the other leg. Mounting one in the same
  // commit that unmounts the other is what makes the amount travel between
  // cards instead of disappearing from one and appearing in the other.
  layoutId: string;
  amount: string;
  currency: Currency;
  tone?: ChipTone;
  onLanded?: () => void;
  className?: string;
}

const toneClass: Record<ChipTone, string> = {
  draft: 'border-dashed border-border bg-muted/60 text-muted-foreground',
  settled: 'border-money-500/40 bg-money-500 text-white shadow-md',
};

export function AmountChip({
  layoutId,
  amount,
  currency,
  tone = 'draft',
  onLanded,
  className,
}: AmountChipProps) {
  return (
    <motion.span
      layoutId={layoutId}
      onLayoutAnimationComplete={onLanded}
      // `layout` keeps the pill's own box in step with the travel, so the
      // border does not lag behind the digits when the two cards are different
      // widths.
      layout
      transition={{ type: 'spring', stiffness: 240, damping: 26, mass: 0.9 }}
      className={cn(
        'money-figure inline-flex items-baseline gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold',
        toneClass[tone],
        className,
      )}
    >
      <span>{formatExact(amount)}</span>
      <span className="text-[0.75em] font-medium uppercase tracking-wide opacity-80">
        {currency}
      </span>
    </motion.span>
  );
}
