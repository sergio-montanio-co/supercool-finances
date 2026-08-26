import { Money } from '@/components/atoms/money';
import { Skeleton } from '@/components/atoms/skeleton';
import type { RecentEntry } from '@/features/accounts/recent-entries';
import { formatDay, formatTime } from '@/lib/date-format';
import { cn } from '@/lib/utils';

export interface EntryPickerProps {
  entries: readonly RecentEntry[];
  value: string | null;
  onChange: (entryId: string) => void;
  isPending: boolean;
  isError: boolean;
  // Distinct per control, so two pickers on one screen are two radio groups.
  name: string;
}

export function EntryPicker({
  entries,
  value,
  onChange,
  isPending,
  isError,
  name,
}: EntryPickerProps) {
  if (isPending) {
    return (
      <div className="flex flex-col gap-2" aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <Skeleton key={row} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-4 text-sm text-break">
        The recent entries could not be read, so there is nothing to aim at.
      </p>
    );
  }

  if (entries.length === 0) {
    return (
      <p className="rounded-md border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
        This identity has posted nothing yet. Make a deposit or a transfer
        first — there has to be an entry before one can be broken.
      </p>
    );
  }

  return (
    <fieldset className="flex max-h-64 flex-col gap-1.5 overflow-y-auto">
      <legend className="sr-only">Pick a journal entry</legend>
      {entries.map((entry) => (
        <label
          key={entry.entryId}
          className={cn(
            'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors',
            'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
            value === entry.entryId
              ? 'border-destructive/50 bg-destructive/5'
              : 'border-border hover:bg-accent',
          )}
        >
          <input
            type="radio"
            name={name}
            value={entry.entryId}
            checked={value === entry.entryId}
            onChange={() => {
              onChange(entry.entryId);
            }}
            className="size-4 shrink-0 accent-money-500 focus-visible:outline-none"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">
              {entry.type.replace(/_/g, ' ').toLowerCase()}
            </span>
            <span className="block truncate font-mono text-[11px] text-muted-foreground">
              {entry.entryId}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <Money
              amount={entry.amount}
              currency={entry.currency}
              size="sm"
              animateChanges={false}
            />
            <span className="block text-[11px] text-muted-foreground">
              {formatDay(entry.occurredAt)} {formatTime(entry.occurredAt)}
            </span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
