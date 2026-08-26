import { useCopy } from '@/lib/use-copy';
import { cn } from '@/lib/utils';

export interface EntryIdProps {
  id: string;
  className?: string;
}

// Entry ids are shown whole, never truncated: two of them side by side being
// character-for-character identical is the entire point of the replay demo,
// and an ellipsis in the middle would be exactly where the doubt lives.
export function EntryId({ id, className }: EntryIdProps) {
  const { copied, copy } = useCopy();

  return (
    <button
      type="button"
      onClick={() => {
        copy(id);
      }}
      aria-label={`Copy entry id ${id}`}
      className={cn(
        'break-all text-left font-mono text-xs text-muted-foreground transition-colors',
        'hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {id}
      {copied ? <span className="ml-2 text-credit">copied</span> : null}
    </button>
  );
}
