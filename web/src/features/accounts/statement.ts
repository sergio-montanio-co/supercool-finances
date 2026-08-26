import { useEffect, useRef, useState } from 'react';

import type { StatementLine } from '@/lib/api/types';
import { FLASH_MS } from '@/lib/motion';

// One line per posting, so an entry that touches this account twice appears
// twice and `entryId` alone is not a key. Counting repeats of the same
// (entry, side, amount) gives a row an identity that survives newer rows being
// prepended above it — which is what `layout` animations key off.
export function statementRowKeys(lines: readonly StatementLine[]): string[] {
  const seen = new Map<string, number>();

  return lines.map((line) => {
    const base = `${line.entryId}:${line.direction}:${line.amount}`;
    const nth = (seen.get(base) ?? 0) + 1;
    seen.set(base, nth);
    return `${base}:${String(nth)}`;
  });
}

const NONE: ReadonlySet<string> = new Set();

// Which rows arrived at the top since the last render. "Load older" appends at
// the bottom and must not flash, so a key only counts as an arrival when it
// sits above every row we had already seen.
export function useArrivedRows(keys: readonly string[]): ReadonlySet<string> {
  const seen = useRef<ReadonlySet<string> | null>(null);
  const [arrived, setArrived] = useState<ReadonlySet<string>>(NONE);

  useEffect(() => {
    const previous = seen.current;
    seen.current = new Set(keys);

    // The first list to paint is not an arrival, it is the statement.
    if (previous === null || previous.size === 0) return;

    const known = keys.findIndex((key) => previous.has(key));
    const top = known === -1 ? keys.length : known;
    const fresh = keys.slice(0, top).filter((key) => !previous.has(key));
    if (fresh.length === 0) return;

    setArrived(new Set(fresh));
    const timer = setTimeout(() => {
      setArrived(NONE);
    }, FLASH_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [keys]);

  return arrived;
}
