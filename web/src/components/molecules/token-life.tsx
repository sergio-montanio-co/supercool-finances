import { ShieldCheck } from 'lucide-react';

import { REMINT_THRESHOLD_SECONDS } from '@/auth/auth-context';
import { cn } from '@/lib/utils';

function mmss(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')}`;
}

// The token's remaining life, in the open. It is re-minted silently at the
// threshold, so this is information rather than a countdown to a failure —
// but a demo that hides its own auth is a demo that explains nothing.
export function TokenLife({ secondsRemaining }: { secondsRemaining: number }) {
  const renewing = secondsRemaining <= REMINT_THRESHOLD_SECONDS;

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs',
        renewing ? 'text-pending' : 'text-muted-foreground',
      )}
      title={
        renewing
          ? 'Renewing the access token in the background'
          : 'Time left on the current access token'
      }
    >
      <ShieldCheck className="size-3.5" aria-hidden="true" />
      <span className="money-figure font-mono">{mmss(secondsRemaining)}</span>
      <span className="sr-only">left on the access token</span>
    </div>
  );
}
