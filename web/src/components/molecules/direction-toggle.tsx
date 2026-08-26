import { ArrowDown } from 'lucide-react';
import { motion } from 'motion/react';

import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';

export type MovementDirection = 'DEPOSIT' | 'WITHDRAWAL';

const OPTIONS = [
  { value: 'DEPOSIT', label: 'Deposit', hint: 'Money enters the account' },
  { value: 'WITHDRAWAL', label: 'Withdraw', hint: 'Money leaves the account' },
] as const;

export interface DirectionToggleProps {
  value: MovementDirection;
  onChange: (value: MovementDirection) => void;
  disabled?: boolean;
}

// One form, one direction switch — not two forms swapped out. The amount, the
// account and the reference are the same request either way; only the side the
// ledger posts to changes, so only the arrow and the accent move.
export function DirectionToggle({
  value,
  onChange,
  disabled,
}: DirectionToggleProps) {
  const deposit = value === 'DEPOSIT';

  return (
    <div className="flex items-center gap-4">
      <motion.span
        aria-hidden="true"
        animate={{ rotate: deposit ? 0 : 180 }}
        transition={springs.snappy}
        className={cn(
          'flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-300',
          deposit
            ? 'bg-money-500/15 text-credit'
            : 'bg-foreground/10 text-debit',
        )}
      >
        <ArrowDown className="size-5" />
      </motion.span>

      <div
        role="radiogroup"
        aria-label="Direction"
        className="relative flex rounded-md border border-border bg-muted/50 p-1"
      >
        {OPTIONS.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              title={option.hint}
              onClick={() => {
                onChange(option.value);
              }}
              className={cn(
                'relative z-10 rounded-sm px-4 py-1.5 text-sm font-medium transition-colors duration-300',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                'disabled:cursor-not-allowed disabled:opacity-50',
                selected
                  ? option.value === 'DEPOSIT'
                    ? 'text-credit'
                    : 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {selected ? (
                <motion.span
                  layoutId="direction-indicator"
                  transition={springs.snappy}
                  aria-hidden="true"
                  className={cn(
                    '-z-10 absolute inset-0 rounded-sm border transition-colors duration-300',
                    option.value === 'DEPOSIT'
                      ? 'border-money-500/40 bg-money-500/15'
                      : 'border-border bg-background',
                  )}
                />
              ) : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
