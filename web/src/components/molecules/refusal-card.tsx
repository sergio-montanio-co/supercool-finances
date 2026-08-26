import { ShieldX } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';

import { Badge } from '@/components/atoms/ui/badge';
import { problemCode, type ProblemError } from '@/lib/api/problem';
import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface RefusalCardProps {
  problem: ProblemError;
  heading?: string;
  // What the viewer should take from this particular refusal.
  note?: ReactNode;
  className?: string;
}

// A refusal the screen expected. These are the cases the demo is built to
// provoke — a spent quote, a reused key with a changed payload — so they are
// rendered as an answer from the ledger, with its status and domain code
// intact, rather than escaping into an error boundary or a toast.
export function RefusalCard({
  problem,
  heading,
  note,
  className,
}: RefusalCardProps) {
  const code = problemCode(problem.type);

  return (
    <motion.div
      role="alert"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.gentle}
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-5',
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <ShieldX className="size-4 shrink-0 text-break" aria-hidden="true" />
        <span className="text-sm font-semibold text-break">
          {heading ?? problem.title}
        </span>
        <Badge variant="danger" className="ml-auto font-mono">
          {problem.status}
        </Badge>
        {code ? (
          <Badge variant="outline" className="font-mono text-[11px]">
            {code}
          </Badge>
        ) : null}
      </div>

      {problem.detail ? (
        <p className="text-sm text-muted-foreground">{problem.detail}</p>
      ) : null}

      {note ? <div className="text-sm">{note}</div> : null}

      {problem.traceId ? (
        <span className="font-mono text-[11px] text-muted-foreground">
          trace {problem.traceId}
        </span>
      ) : null}
    </motion.div>
  );
}
