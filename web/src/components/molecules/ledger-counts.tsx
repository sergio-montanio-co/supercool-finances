import { motion } from 'motion/react';

import type { LedgerCounts as Counts } from '@/lib/api/types';
import { listItem, stagger } from '@/lib/motion';

const TILES: readonly { key: keyof Counts; label: string; hint: string }[] = [
  {
    key: 'entries',
    label: 'Entries',
    hint: 'Rows in the journal. Only ever appended.',
  },
  {
    key: 'postings',
    label: 'Postings',
    hint: 'Legs across those entries. Never fewer than two per entry.',
  },
  {
    key: 'accounts',
    label: 'Accounts',
    hint: 'Open accounts, customer and bank.',
  },
];

export function LedgerCounts({ counts }: { counts: Counts }) {
  return (
    <motion.dl
      variants={stagger}
      initial="initial"
      animate="animate"
      className="grid gap-3 sm:grid-cols-3"
    >
      {TILES.map((tile) => (
        <motion.div
          key={tile.key}
          variants={listItem}
          className="rounded-md border border-border bg-background p-4"
        >
          <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {tile.label}
          </dt>
          <dd className="money-figure mt-1 text-2xl font-semibold">
            {counts[tile.key].toLocaleString()}
          </dd>
          <p className="mt-1 text-xs text-muted-foreground">{tile.hint}</p>
        </motion.div>
      ))}
    </motion.dl>
  );
}
