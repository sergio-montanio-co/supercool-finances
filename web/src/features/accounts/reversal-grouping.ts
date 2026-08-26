import type { StatementLine } from '@/lib/api/types';
import type { ReversalIndex } from '@/lib/reversal-index';

export interface KeyedLine {
  key: string;
  line: StatementLine;
}

export interface StatementGroup extends KeyedLine {
  // Compensating lines lifted out of their own chronological slot and shown
  // under the entry they undo. The journal still has them where it put them —
  // this is the statement making the pair readable, not hiding the order.
  compensating: KeyedLine[];
}

// The statement carries no `reversalOf`, so the pairing comes from the index of
// reversals this session watched happen. A reversal whose original is not on
// screen — an older page, or one posted before the tab opened — stays exactly
// where the ledger put it and reads as its own REVERSAL line.
export function groupReversals(
  lines: readonly StatementLine[],
  keys: readonly string[],
  index: ReversalIndex,
): StatementGroup[] {
  const present = new Set(lines.map((line) => line.entryId));
  const groups: StatementGroup[] = [];
  const byEntry = new Map<string, StatementGroup>();
  const held: KeyedLine[] = [];

  lines.forEach((line, position) => {
    const key = keys[position] ?? line.entryId;
    const link = index.byReversal.get(line.entryId);

    if (link && present.has(link.reversalOf)) {
      held.push({ key, line });
      return;
    }

    const group: StatementGroup = { key, line, compensating: [] };
    groups.push(group);
    // An entry that touched this account twice is two rows; the compensating
    // lines hang off the first of them.
    if (!byEntry.has(line.entryId)) byEntry.set(line.entryId, group);
  });

  for (const candidate of held) {
    const link = index.byReversal.get(candidate.line.entryId);
    const group = link ? byEntry.get(link.reversalOf) : undefined;
    if (group) group.compensating.push(candidate);
    else groups.push({ ...candidate, compensating: [] });
  }

  return groups;
}
