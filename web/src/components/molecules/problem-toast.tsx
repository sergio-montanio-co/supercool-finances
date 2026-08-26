import { Check, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { ProblemError } from '@/lib/api/problem';
import { useCopy } from '@/lib/use-copy';

function TraceId({ traceId }: { traceId: string }) {
  const { copied, copy } = useCopy();

  return (
    <button
      type="button"
      onClick={() => {
        copy(traceId);
      }}
      className="mt-2 inline-flex items-center gap-1.5 rounded-sm font-mono text-[11px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Copy trace id ${traceId}`}
    >
      <span className="opacity-70">trace</span>
      <span>{traceId}</span>
      {copied ? (
        <Check className="size-3 text-credit" aria-hidden="true" />
      ) : (
        <Copy className="size-3" aria-hidden="true" />
      )}
    </button>
  );
}

// The trace id is the only handle a user has on a 500, so it is always on the
// toast and always copyable — support asking "what was the trace id?" should
// never mean asking them to reproduce the error.
export function toastProblem(error: unknown): void {
  const problem =
    error instanceof ProblemError
      ? error
      : new ProblemError({
          status: 0,
          title: 'Something went wrong',
          detail: error instanceof Error ? error.message : undefined,
        });

  toast.error(problem.title, {
    description: (
      <div>
        {problem.detail ? <p>{problem.detail}</p> : null}
        {problem.traceId ? <TraceId traceId={problem.traceId} /> : null}
      </div>
    ),
  });
}
