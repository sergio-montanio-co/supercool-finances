import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { StatementTable } from '@/components/organisms/statement-table';
import type { StatementLine } from '@/lib/api/types';
import { server } from '@/test/msw/server';

const ACCOUNT = 'customer:sergio:USD';
const PAGE_SIZE = 25;

function line(index: number, occurredAt: string): StatementLine {
  return {
    entryId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    type: 'DEPOSIT',
    occurredAt,
    direction: index % 2 === 0 ? 'CREDIT' : 'DEBIT',
    amount: `${String(100 + index)}.00`,
    currency: 'USD',
    counterparties: ['system:settlement:USD'],
  };
}

// Newest first, as the API returns them, except for one adjacent pair that is
// deliberately out of chronological order. Anything that sorts on the client
// would swap those two back; the ledger's order is the one that is correct.
const NEWEST: StatementLine[] = Array.from({ length: PAGE_SIZE }, (_, index) =>
  line(index, `2026-08-${String(25 - index).padStart(2, '0')}T10:00:00.000Z`),
);
NEWEST[3] = line(3, '2026-08-19T10:00:00.000Z');
NEWEST[4] = line(4, '2026-08-21T10:00:00.000Z');

const OLDEST: StatementLine[] = [
  line(90, '2026-07-03T10:00:00.000Z'),
  line(91, '2026-07-02T10:00:00.000Z'),
];

function renderedAmounts(): string[] {
  return Array.from(document.querySelectorAll('[data-slot="money"]')).map(
    (node) => node.getAttribute('aria-label') ?? '',
  );
}

describe('statement paging', () => {
  it('pages backwards on `before` and keeps the order the API returned', async () => {
    const requests: { limit: string | null; before: string | null }[] = [];

    server.use(
      http.get('*/v1/accounts/:accountId/statement', ({ request }) => {
        const url = new URL(request.url);
        const before = url.searchParams.get('before');
        requests.push({ limit: url.searchParams.get('limit'), before });
        return HttpResponse.json(before === null ? NEWEST : OLDEST);
      }),
    );

    render(
      <AppProviders>
        <StatementTable accountId={ACCOUNT} />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(renderedAmounts()).toHaveLength(PAGE_SIZE);
    });

    // The first read has no cursor: it asks for the newest page.
    expect(requests).toEqual([{ limit: String(PAGE_SIZE), before: null }]);

    await userEvent.click(screen.getByRole('button', { name: 'Load older' }));

    // The cursor is the `occurredAt` of the oldest line we hold, which is the
    // last row — not the smallest timestamp on the page.
    await waitFor(() => {
      expect(requests).toHaveLength(2);
    });
    expect(requests[1]).toEqual({
      limit: String(PAGE_SIZE),
      before: NEWEST[PAGE_SIZE - 1]?.occurredAt,
    });

    await waitFor(() => {
      expect(renderedAmounts()).toHaveLength(PAGE_SIZE + OLDEST.length);
    });

    expect(renderedAmounts()).toEqual(
      [...NEWEST, ...OLDEST].map((row) => `${row.amount} ${row.currency}`),
    );
  });

  it('stops offering older pages once a short page comes back', async () => {
    server.use(
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json(OLDEST),
      ),
    );

    render(
      <AppProviders>
        <StatementTable accountId={ACCOUNT} />
      </AppProviders>,
    );

    await waitFor(() => {
      expect(renderedAmounts()).toHaveLength(OLDEST.length);
    });

    // A page shorter than the limit is the end of the account. Asking again
    // would only re-read the same tail.
    expect(
      screen.queryByRole('button', { name: 'Load older' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('That is the whole account — nothing older exists.'),
    ).toBeInTheDocument();
  });
});
