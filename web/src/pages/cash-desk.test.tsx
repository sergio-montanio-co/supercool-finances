import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { CashDeskPage } from '@/pages/cash-desk';
import { problemResponse } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

function signInAsSergio(): void {
  sessionStorage.setItem(
    'supercool.auth',
    JSON.stringify({
      subject: 'user-sergio',
      token: 'jwt-sergio',
      expiresAt: Date.now() + 900_000,
    }),
  );
}

function renderCashDesk() {
  return render(
    <AppProviders>
      <MemoryRouter>
        <CashDeskPage />
      </MemoryRouter>
    </AppProviders>,
  );
}

describe('cash desk', () => {
  beforeEach(() => {
    signInAsSergio();
  });

  it('lands an insufficient-funds refusal on the amount field, not in a toast', async () => {
    server.use(
      http.post('*/v1/accounts/:accountId/withdrawals', () =>
        problemResponse(422, {
          type: '/errors/insufficient-funds',
          title: 'Insufficient funds',
          detail:
            'Account customer:sergio:USD has 250.00 available and cannot fund 900.00',
          instance: '/v1/accounts/customer:sergio:USD/withdrawals',
          traceId: 'trace-insufficient',
        }),
      ),
    );

    renderCashDesk();

    await userEvent.click(screen.getByRole('radio', { name: 'Withdraw' }));
    await userEvent.type(screen.getByLabelText('Amount'), '900.00');
    await userEvent.click(
      screen.getByRole('button', { name: 'Post withdrawal' }),
    );

    const message = await screen.findByRole('alert');
    expect(message).toHaveTextContent('Not enough funds — 250.00 USD available.');

    // The message is wired to the input, so a screen reader hears it as the
    // field's own error rather than as loose text on the page.
    const amount = screen.getByLabelText('Amount');
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAttribute(
      'aria-describedby',
      message.getAttribute('id'),
    );

    // A toast would leave the field looking accepted.
    expect(screen.queryByText('Insufficient funds')).not.toBeInTheDocument();
    expect(screen.queryByText('trace-insufficient')).not.toBeInTheDocument();
  });

  it('sends the amount as an exact string with an idempotency key', async () => {
    const sent: { body: unknown; key: string | null }[] = [];

    server.use(
      http.post('*/v1/accounts/:accountId/deposits', async ({ request }) => {
        sent.push({
          body: await request.json(),
          key: request.headers.get('Idempotency-Key'),
        });
        return HttpResponse.json(
          {
            entryId: '00000000-0000-4000-8000-000000000009',
            postedAt: '2026-08-25T12:00:00.000Z',
            amount: { amount: '40.50', currency: 'USD' },
            balance: '290.50',
            replayed: false,
          },
          { status: 201 },
        );
      }),
      http.get('*/v1/accounts/:accountId/balance', ({ params }) =>
        HttpResponse.json({
          accountId: String(params.accountId),
          balance: '290.50',
          currency: 'USD',
        }),
      ),
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json([]),
      ),
    );

    renderCashDesk();

    await userEvent.type(screen.getByLabelText('Amount'), '40.50');
    await userEvent.click(screen.getByRole('button', { name: 'Post deposit' }));

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });

    expect(sent[0]?.body).toEqual({
      amount: { amount: '40.50', currency: 'USD' },
    });
    expect(sent[0]?.key?.length).toBeGreaterThanOrEqual(8);

    expect(
      await screen.findByText('00000000-0000-4000-8000-000000000009'),
    ).toBeInTheDocument();
    expect(screen.getByText('New entry')).toBeInTheDocument();
    expect(screen.getByLabelText('290.50 USD')).toBeInTheDocument();
  });

  // A posted receipt is a record of what happened. Selecting another account
  // afterwards must not re-label the figure it is showing.
  it('keeps a posted receipt labelled with the account it was posted to', async () => {
    server.use(
      http.post('*/v1/accounts/:accountId/deposits', () =>
        HttpResponse.json(
          {
            entryId: '00000000-0000-4000-8000-00000000000a',
            postedAt: '2026-08-25T12:00:00.000Z',
            amount: { amount: '40.50', currency: 'USD' },
            balance: '290.50',
            replayed: false,
          },
          { status: 201 },
        ),
      ),
      http.get('*/v1/accounts/:accountId/balance', ({ params }) =>
        HttpResponse.json({
          accountId: String(params.accountId),
          balance: '290.50',
          currency: 'USD',
        }),
      ),
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json([]),
      ),
    );

    renderCashDesk();

    await userEvent.type(screen.getByLabelText('Amount'), '40.50');
    await userEvent.click(screen.getByRole('button', { name: 'Post deposit' }));

    const receipt = await screen.findByTestId('movement-receipt');
    await waitFor(() => {
      expect(receipt).toHaveTextContent('USD');
    });

    await userEvent.click(
      screen.getByRole('radio', { name: /customer:sergio:MXN/i }),
    );

    // The balance came back from a USD account; it is not an MXN figure now.
    expect(receipt).not.toHaveTextContent('MXN');
    expect(
      screen.getByRole('link', { name: /view statement/i }),
    ).toHaveAttribute('href', '/accounts/customer%3Asergio%3AUSD');
  });
});
