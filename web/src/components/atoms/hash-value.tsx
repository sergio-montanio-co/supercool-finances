import { useCopy } from '@/lib/use-copy';
import { cn } from '@/lib/utils';

const GENESIS_HASH = '0'.repeat(64);

export interface HashValueProps {
  hash: string;
  label: string;
  tone?: 'neutral' | 'break';
  className?: string;
}

// Two sha256 hashes only differ somewhere, and the reader has no idea where.
// Both ends are kept and the middle goes, the whole value is in `title` and on
// the clipboard, and the digits are mono so a comparison lines up character
// under character.
export function HashValue({
  hash,
  label,
  tone = 'neutral',
  className,
}: HashValueProps) {
  const { copied, copy } = useCopy();
  const genesis = hash === GENESIS_HASH;

  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <button
        type="button"
        onClick={() => {
          copy(hash);
        }}
        title={hash}
        aria-label={`Copy ${label} hash ${hash}`}
        className={cn(
          'truncate rounded-sm text-left font-mono text-xs transition-colors',
          'hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          tone === 'break' ? 'text-break' : 'text-muted-foreground',
        )}
      >
        {genesis ? (
          <span className="text-muted-foreground">
            {`${hash.slice(0, 8)}…${hash.slice(-8)}`}
            <span className="ml-2 font-sans not-italic">genesis</span>
          </span>
        ) : (
          `${hash.slice(0, 12)}…${hash.slice(-12)}`
        )}
        {copied ? <span className="ml-2 text-credit">copied</span> : null}
      </button>
    </div>
  );
}
