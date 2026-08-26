import { motion } from 'motion/react';

import { cn } from '@/lib/utils';

// The idempotency key doing its job, said as loudly as the screen can say it.
// Amber rather than red on purpose: a replay is the ledger behaving correctly,
// not a failure, and red is reserved in this palette for a break.
//
// Under `prefers-reduced-motion` the root `<MotionConfig reducedMotion="user">`
// drops the scale and rotation and the stamp simply appears — the word is the
// content, the thump is decoration.
export function ReplayStamp({ className }: { className?: string }) {
  return (
    <motion.span
      initial={{ scale: 1.6, rotate: -9, opacity: 0 }}
      animate={{ scale: 1, rotate: -4, opacity: 1 }}
      // Underdamped, so it overshoots slightly and settles — a stamp pressed
      // onto paper rather than a label fading in.
      transition={{ type: 'spring', stiffness: 430, damping: 13, mass: 0.9 }}
      className={cn(
        'inline-flex select-none items-center rounded-md border-2 border-warn/70 px-3 py-1',
        'text-sm font-extrabold uppercase tracking-[0.18em] text-pending',
        className,
      )}
    >
      Replayed
    </motion.span>
  );
}
