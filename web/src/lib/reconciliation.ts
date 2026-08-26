import type { ChainBreak, TamperKind } from './api/types';

interface ReasonCopy {
  label: string;
  meaning: string;
}

// Two different accusations, and conflating them would lose the whole point of
// reporting them separately.
export const CHAIN_BREAK_REASONS: Record<ChainBreak['reason'], ReasonCopy> = {
  CONTENT_ALTERED: {
    label: 'Content altered',
    meaning:
      'The entry no longer hashes to the hash stored beside it. Somebody edited a row that was already sealed.',
  },
  LINK_BROKEN: {
    label: 'Link broken',
    meaning:
      'This entry names a predecessor that is not the entry before it. Somebody removed or reordered a row.',
  },
};

export interface TamperControl {
  kind: TamperKind;
  label: string;
  // What the picker has to hand it.
  target: 'account' | 'entry';
  // Said in the confirm dialog, before anything is written.
  breaks: string;
  // Which section of the report is expected to catch it.
  caught: string;
}

// The three attacks do not cost the same, and the report does not catch them
// the same way. Saying which section should light up *before* the button is
// pressed is what turns the report into a claim the reader can check.
export const TAMPER_CONTROLS: readonly TamperControl[] = [
  {
    kind: 'EDIT_BALANCE',
    label: 'Edit a stored balance',
    target: 'account',
    breaks:
      'Adds 50.00 to the stored balance of this account without writing a posting to justify it. account_balances is a derived cache with no append-only trigger, so this needs nothing but an UPDATE.',
    caught:
      'Balance discrepancies. The journal is untouched, so the hash chain still verifies and the trial balance still nets to zero — only recomputing the balance from the postings finds this.',
  },
  {
    kind: 'EDIT_POSTING',
    label: 'Edit a posting',
    target: 'entry',
    breaks:
      'Raises one leg of this entry by 50.00. postings is append-only in the database, so this first has to disable the trigger — table-owner privilege, not merely write access.',
    caught:
      'All three checks at once: the entry stops balancing, it stops hashing to its stored hash, and the account it touched stops agreeing with its stored balance.',
  },
  {
    kind: 'DELETE_ENTRY',
    label: 'Delete an entry',
    target: 'entry',
    breaks:
      'Removes this entry and everything that references it — its postings, outbox events and idempotency records. Also requires the append-only triggers to be disabled.',
    caught:
      'The hash chain, as a broken link: the entry that came after it still points at a predecessor that is gone.',
  },
];
