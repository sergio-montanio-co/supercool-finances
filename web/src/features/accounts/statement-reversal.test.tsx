import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { StatementTable } from '@/components/organisms/statement-table';
import type { StatementLine } from '@/lib/api/types';
import { problemResponse } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

const ACCOUNT = 'customer:sergio:USD';
const ORIGINAL = '11111111-1111-4111-8111-111111111111';
const COMPENSATING = '22222222-2222-4222-8222-222222222222';

const original: StatementLine = {
  entryId: ORIGINAL,
  type: 'TRANSFER',
  occurredAt: '2026-08-25T10:00:00.000Z',
  direction: 'DEBIT',
  amount: '120.00',
  currency: 'USD',
  counterparties: ['customer:maria:USD'],
  reference: 'invoice 4021',
};

// What the ledger writes: a new entry with the legs the other way round. The
// original is not edited and not removed, because the journal only appends.
const compensating: StatementLine = {
  entryId: COMPENSATING,
  type: 'REVERSAL',
  occurredAt: '2026-08-25T11:00:00.000Z',
  direction: 'CREDIT',
  amount: '120.00',
  currency: 'USD',
  counterparties: ['customer:maria:USD'],
  reference: 'sent twice',
};

function reverseTheRow(): Promise<void> {
  return (async () => {
    await userEvent.click(
      screen.getByRole('button', { name: `Reverse entry ${ORIGINAL}` }),
    );
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'sent twice');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Post the reversal' }),
    );
  })();
}

function renderStatement() {
  return render(
    <AppProviders>
      <StatementTable accountId={ACCOUNT} />
    </AppProviders>,
  );
}

describe('reversing an entry from the statement', () => {
  it('leaves the original on screen and hangs the compensating entry under it', async () => {
    let reversed = false;

    server.use(
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json(reversed ? [compensating, original] : [original]),
      ),
      http.post('*/v1/transfers/reversals', () => {
        reversed = true;
        return HttpResponse.json(
          {
            entryId: COMPENSATING,
            reversalOf: ORIGINAL,
            postedAt: compensating.occurredAt,
            balances: { [ACCOUNT]: '370.00' },
            replayed: false,
          },
          { status: 201 },
        );
      }),
    );

    renderStatement();

    await screen.findByRole('button', { name: `Reverse entry ${ORIGINAL}` });
    await reverseTheRow();

    // The compensating entry arrives, and the original is still there.
    await screen.findByText('Reversed');
    expect(screen.getByText('invoice 4021')).toBeInTheDocument();
    expect(screen.getByTitle(`reverses entry ${ORIGINAL}`)).toBeInTheDocument();

    // Struck through, not deleted: the row the ledger cannot remove is a row
    // the statement does not remove either.
    const rows = screen.getAllByRole('row');
    const originalRow = rows.find((row) =>
      row.textContent?.includes('invoice 4021'),
    );
    expect(originalRow?.className).toContain('line-through');

    // Two postings against this account, both on screen, both readable.
    expect(screen.getAllByLabelText('120.00 USD')).toHaveLength(2);
  });

  it('renders a second attempt as the ledger refusing, with the original untouched', async () => {
    let attempts = 0;
    let reversed = false;

    server.use(
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json(reversed ? [compensating, original] : [original]),
      ),
      http.post('*/v1/transfers/reversals', () => {
        attempts += 1;
        if (attempts === 1) {
          reversed = true;
          return HttpResponse.json(
            {
              entryId: COMPENSATING,
              reversalOf: ORIGINAL,
              postedAt: compensating.occurredAt,
              balances: { [ACCOUNT]: '370.00' },
              replayed: false,
            },
            { status: 201 },
          );
        }
        return problemResponse(409, {
          type: '/errors/entry-already-reversed',
          title: 'Entry already reversed',
          detail: `Entry ${ORIGINAL} has already been reversed`,
          instance: '/v1/transfers/reversals',
          traceId: 'trace-already-reversed',
        });
      }),
    );

    renderStatement();

    await screen.findByRole('button', { name: `Reverse entry ${ORIGINAL}` });
    await reverseTheRow();
    await screen.findByText('Reversed');

    await userEvent.click(
      screen.getByRole('button', { name: `Reverse entry ${ORIGINAL} again` }),
    );
    const second = await screen.findByRole('dialog');
    await userEvent.type(within(second).getByLabelText('Reason'), 'again');
    await userEvent.click(
      within(second).getByRole('button', { name: 'Post the reversal' }),
    );

    const refusal = await screen.findByRole('alert');
    expect(within(refusal).getByText('409')).toBeInTheDocument();
    expect(
      within(refusal).getByText('ENTRY_ALREADY_REVERSED'),
    ).toBeInTheDocument();

    // A refusal is not a rollback: everything the ledger did post is still on
    // the statement.
    await waitFor(() => {
      expect(attempts).toBe(2);
    });
    expect(screen.getByText('invoice 4021')).toBeInTheDocument();
    expect(screen.getByTitle(`reverses entry ${ORIGINAL}`)).toBeInTheDocument();
  });
});
