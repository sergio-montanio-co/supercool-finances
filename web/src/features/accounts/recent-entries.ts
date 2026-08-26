import { useQueries } from '@tanstack/react-query';

import { api } from '@/lib/api/endpoints';
import type { Currency, StatementLine } from '@/lib/api/types';
import type { DemoAccount } from '@/lib/directory';
import { queryKeys, staleTimes } from '@/lib/query-keys';

export interface RecentEntry {
  entryId: string;
  type: string;
  occurredAt: string;
  amount: string;
  currency: Currency;
  // Which of the caller's accounts this entry was found through.
  accountId: string;
}

export interface RecentEntries {
  entries: RecentEntry[];
  isPending: boolean;
  isError: boolean;
}

const PER_ACCOUNT = 20;
const DEFAULT_MAX = 8;

// An entry that touches an account twice is two statement lines and one entry;
// the tamper controls take an entry id, so the second line is a duplicate.
function newestFirst(
  lines: { line: StatementLine; accountId: string }[],
  max: number,
): RecentEntry[] {
  const byEntry = new Map<string, RecentEntry>();

  for (const { line, accountId } of lines) {
    if (byEntry.has(line.entryId)) continue;
    byEntry.set(line.entryId, {
      entryId: line.entryId,
      type: line.type,
      occurredAt: line.occurredAt,
      amount: line.amount,
      currency: line.currency,
      accountId,
    });
  }

  return [...byEntry.values()]
    .sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1))
    .slice(0, max);
}

// There is no route that lists journal entries, and there should not be: an
// auditor reads the book, a customer reads their own statement. So the entry
// ids the chaos controls can aim at are the ones the signed-in identity can
// already see on its own accounts.
export function useRecentEntries(
  accounts: readonly DemoAccount[],
  max = DEFAULT_MAX,
): RecentEntries {
  return useQueries({
    queries: accounts.map((account) => ({
      queryKey: queryKeys.recentEntries(account.id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.statement(account.id, { limit: PER_ACCOUNT }, signal),
      staleTime: staleTimes.statement,
    })),
    combine: (results): RecentEntries => ({
      entries: newestFirst(
        results.flatMap((result, index) =>
          (result.data ?? []).map((line) => ({
            line,
            accountId: accounts[index]?.id ?? '',
          })),
        ),
        max,
      ),
      isPending: results.some((result) => result.isPending),
      isError: results.some((result) => result.isError),
    }),
  });
}
