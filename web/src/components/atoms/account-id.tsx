import { Check, Copy } from 'lucide-react';

import { useCopy } from '@/lib/use-copy';
import { cn } from '@/lib/utils';

export interface AccountIdProps {
  id: string;
  // Characters kept at each end before the ellipsis takes the middle.
  head?: number;
  tail?: number;
  className?: string;
  showCopy?: boolean;
}

// The end of an account id is the part that identifies it — `:USD` versus
// `:MXN` — so the middle is what gets dropped, never the tail.
function truncateMiddle(value: string, head: number, tail: number): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function AccountId({
  id,
  head = 16,
  tail = 8,
  className,
  showCopy = true,
}: AccountIdProps) {
  const { copied, copy } = useCopy();

  const shared = cn(
    'group inline-flex max-w-full items-center gap-1.5 rounded-sm font-mono text-xs',
    'text-muted-foreground transition-colors',
    className,
  );
  const truncated = truncateMiddle(id, head, tail);

  // Non-copyable ids render as text, not a disabled button: this atom is used
  // inside clickable cards, and a button inside a button is invalid HTML.
  if (!showCopy) {
    return (
      <span className={shared} title={id}>
        <span className="truncate">{truncated}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        copy(id);
      }}
      title={id}
      aria-label={`Copy account id ${id}`}
      className={cn(
        shared,
        'hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      <span className="truncate">{truncated}</span>
      {copied ? (
        <Check className="size-3 shrink-0 text-credit" aria-hidden="true" />
      ) : (
        <Copy
          className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
