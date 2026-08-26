import { Link2Off, PencilLine } from 'lucide-react';

import { HashValue } from '@/components/atoms/hash-value';
import { EntryId } from '@/components/atoms/entry-id';
import { Badge } from '@/components/atoms/ui/badge';
import type { ChainBreak } from '@/lib/api/types';
import { CHAIN_BREAK_REASONS } from '@/lib/reconciliation';
import { useSpotlight } from '@/lib/use-spotlight';
import { cn } from '@/lib/utils';

export interface ChainReportProps {
  entriesVerified: number;
  breaks: readonly ChainBreak[];
  // The entry a tamper control just aimed at, if the chain caught it.
  spotlight?: string | null;
}

const ICONS = {
  CONTENT_ALTERED: PencilLine,
  LINK_BROKEN: Link2Off,
} as const;

function BreakCard({
  chainBreak,
  spotlit,
}: {
  chainBreak: ChainBreak;
  spotlit: boolean;
}) {
  const ref = useSpotlight<HTMLLIElement>(spotlit);
  const reason = CHAIN_BREAK_REASONS[chainBreak.reason];
  const Icon = ICONS[chainBreak.reason];

  return (
    <li
      ref={ref}
      data-entry={chainBreak.entryId}
      className={cn(
        'flex flex-col gap-3 rounded-md border p-4',
        'break-pulse',
        spotlit && 'ring-2 ring-destructive ring-offset-2 ring-offset-card',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Icon className="size-4 shrink-0 text-break" aria-hidden="true" />
        <span className="text-sm font-semibold text-break">{reason.label}</span>
        <Badge variant="outline" className="font-mono text-[11px]">
          sequence {chainBreak.sequence}
        </Badge>
        <Badge variant="danger" className="font-mono text-[11px]">
          {chainBreak.reason}
        </Badge>
      </div>

      <p className="text-sm text-muted-foreground">{reason.meaning}</p>

      <EntryId id={chainBreak.entryId} />

      <div className="grid gap-3 sm:grid-cols-2">
        <HashValue label="Expected" hash={chainBreak.expected} />
        <HashValue label="Found" hash={chainBreak.found} tone="break" />
      </div>
    </li>
  );
}

export function ChainReport({
  entriesVerified,
  breaks,
  spotlight = null,
}: ChainReportProps) {
  return (
    <div className="flex flex-col gap-3">
      <p
        className={cn(
          'rounded-md border px-4 py-3 text-sm',
          breaks.length === 0
            ? 'border-money-500/30 bg-money-500/5'
            : 'border-destructive/40 bg-destructive/5',
        )}
      >
        <span className="money-figure font-semibold">
          {entriesVerified.toLocaleString()}
        </span>{' '}
        {entriesVerified === 1 ? 'entry' : 'entries'} re-hashed from the genesis
        hash forward.{' '}
        {breaks.length === 0
          ? 'Every link holds and every row still hashes to the hash stored beside it.'
          : `${String(breaks.length)} ${breaks.length === 1 ? 'link does not' : 'links do not'} hold.`}
      </p>

      {breaks.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {breaks.map((chainBreak) => (
            <BreakCard
              key={`${chainBreak.entryId}:${chainBreak.reason}`}
              chainBreak={chainBreak}
              spotlit={spotlight === chainBreak.entryId}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
