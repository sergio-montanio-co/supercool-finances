import { Biohazard, X } from 'lucide-react';
import { motion } from 'motion/react';

import { Badge } from '@/components/atoms/ui/badge';
import type { TamperResult } from '@/lib/api/types';
import { springs } from '@/lib/motion';
import { TAMPER_CONTROLS } from '@/lib/reconciliation';

export interface TamperNoteProps {
  result: TamperResult;
  onDismiss: () => void;
}

// The API says what it broke, in its own words. Printing that above the report
// is what makes the report checkable: the reader arrives at the sections below
// with an expectation already stated, instead of reading the numbers and then
// deciding what they must mean.
export function TamperNote({ result, onDismiss }: TamperNoteProps) {
  const control = TAMPER_CONTROLS.find((item) => item.kind === result.kind);

  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.gentle}
      className="flex gap-3 rounded-lg border border-warn/50 bg-warn/5 p-5"
    >
      <Biohazard className="mt-0.5 size-5 shrink-0 text-pending" aria-hidden="true" />

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-pending">
            The book was broken on purpose
          </span>
          <Badge variant="pending" className="font-mono text-[11px]">
            {result.kind}
          </Badge>
          <Badge variant="outline" className="font-mono text-[11px]">
            {result.target}
          </Badge>
        </div>

        <p className="text-sm">{result.note}</p>

        {control ? (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">
              What should catch it:
            </span>{' '}
            {control.caught}
          </p>
        ) : null}
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss the tamper note"
        className="h-fit rounded-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </motion.div>
  );
}
