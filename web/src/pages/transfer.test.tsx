import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { TransferPage } from '@/pages/transfer';
import { problemResponse } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

const SERGIO_USD = 'customer:sergio:USD';
const MARIA_USD = 'customer:maria:USD';

const ENTRY_ID = '11111111-1111-4111-8111-111111111111';
const AFTER = { [SERGIO_USD]: '4750.00', [MARIA_USD]: '1450.00' };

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

// The ledger's idempotency record, in miniature: the first request under a key
// is executed and stored, and every later one under that key is answered from
// the store — unless the payload has changed, which is a conflict.
function ledgerWithIdempotency() {
  const posts: { key: string; body: { amount: { amount: string } } }[] = [];
  const stored = new Map<string, { payload: string; amount: string }>();

  server.use(
    http.get('*/v1/accounts/:accountId/balance', ({ params }) => {
      const accountId = String(params.accountId);
      return HttpResponse.json({
        accountId,
        balance: accountId === SERGIO_USD ? '5000.00' : '1200.00',
        currency: 'USD',
      });
    }),

    http.post('*/v1/transfers', async ({ request }) => {
      const key = request.headers.get('Idempotency-Key') ?? '';
      const body = (await request.json()) as { amount: { amount: string } };
      posts.push({ key, body });

      const payload = JSON.stringify(body);
      const seen = stored.get(key);

      if (seen && seen.payload !== payload) {
        return problemResponse(422, {
          type: '/errors/idempotency-conflict',
          title: 'Idempotency conflict',
          detail: `Idempotency key ${key} was already used with a different request payload`,
          instance: '/v1/transfers',
          traceId: 'trace-conflict',
        });
      }

      const replayed = seen !== undefined;
      if (!seen) stored.set(key, { payload, amount: body.amount.amount });

      return HttpResponse.json(
        {
          entryId: ENTRY_ID,
          postedAt: '2026-08-25T12:00:00.000Z',
          amount: { amount: body.amount.amount, currency: 'USD' },
          balances: AFTER,
          replayed,
        },
        { status: replayed ? 200 : 201 },
      );
    }),
  );

  return posts;
}

function renderTransfer() {
  return render(
    <AppProviders>
      <MemoryRouter>
        <TransferPage />
      </MemoryRouter>
    </AppProviders>,
  );
}

describe('transfer — the idempotency demo', () => {
  beforeEach(() => {
    signInAsSergio();
  });

  it('sends the same request twice under one key and stamps only the second REPLAYED', async () => {
    const posts = ledgerWithIdempotency();
    renderTransfer();

    await userEvent.type(screen.getByLabelText('Amount'), '250.00');
    await userEvent.click(
      screen.getByRole('button', { name: 'Send the same request twice' }),
    );

    await screen.findByText('Second response');

    // Two POSTs really went out, and they carried the same key and the same
    // body. Without both of those this demonstrates nothing.
    await waitFor(() => {
      expect(posts).toHaveLength(2);
    });
    expect(posts[0]?.key).toBe(posts[1]?.key);
    expect(posts[0]?.key.length).toBeGreaterThanOrEqual(8);
    expect(posts[0]?.body).toEqual(posts[1]?.body);

    // One stamp across the pair: the first response was a new entry, the
    // second was the stored answer to a request the ledger had already seen.
    expect(screen.getAllByText('Replayed')).toHaveLength(1);
    expect(screen.getByText('New entry')).toBeInTheDocument();

    // Both cards name the same entry.
    const entries = screen.getAllByRole('button', {
      name: `Copy entry id ${ENTRY_ID}`,
    });
    expect(entries).toHaveLength(2);

    // And the sentence the demo is for, computed from what came back.
    expect(
      screen.getByText(/the ledger wrote one entry and the balance moved once/i),
    ).toBeInTheDocument();
  });

  // The demo below the form posts real money. Leaving the form's own receipt on
  // screen would put two different balances for one account side by side.
  it('drops the form receipt when the demo moves money underneath it', async () => {
    ledgerWithIdempotency();
    renderTransfer();

    await userEvent.type(screen.getByLabelText('Amount'), '250.00');
    await userEvent.click(screen.getByRole('button', { name: 'Send transfer' }));

    const receipt = await screen.findByTestId('transfer-receipt');
    expect(receipt).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Send the same request twice' }),
    );

    await waitFor(() => {
      expect(screen.queryByTestId('transfer-receipt')).not.toBeInTheDocument();
    });
  });

  it('refuses the same key with a changed payload, and says so instead of crashing', async () => {
    const posts = ledgerWithIdempotency();
    renderTransfer();

    await userEvent.type(screen.getByLabelText('Amount'), '250.00');
    await userEvent.click(
      screen.getByRole('button', { name: 'Send the same request twice' }),
    );
    await screen.findByText('Second response');

    await userEvent.click(
      screen.getByRole('button', { name: 'Reuse that key with a changed amount' }),
    );

    expect(await screen.findByText('IDEMPOTENCY_CONFLICT')).toBeInTheDocument();
    expect(screen.getByText('422')).toBeInTheDocument();

    // The third POST reused the key from the first two and changed only the
    // amount — one whole unit up, so the difference is visible on screen.
    await waitFor(() => {
      expect(posts).toHaveLength(3);
    });
    expect(posts[2]?.key).toBe(posts[0]?.key);
    expect(posts[2]?.body.amount.amount).toBe('251.00');
  });
});

// The API guards `GET /v1/accounts/:id/balance` with the ownership guard, and a
// transfer destination is by definition somebody else's account. Sending money
// to an account is not permission to read it, so the screen must not ask.
describe("transfer — the destination's balance", () => {
  beforeEach(() => {
    signInAsSergio();
  });

  it('never asks for a balance the ownership guard would refuse', async () => {
    const asked: string[] = [];

    server.use(
      http.get('*/v1/accounts/:accountId/balance', ({ params }) => {
        const accountId = String(params.accountId);
        asked.push(accountId);

        if (!accountId.startsWith('customer:sergio:')) {
          return problemResponse(403, {
            type: '/errors/403',
            title: 'Forbidden',
            detail: 'The account does not exist or does not belong to you',
            instance: `/v1/accounts/${accountId}/balance`,
            traceId: 'trace-forbidden',
          });
        }

        return HttpResponse.json({
          accountId,
          balance: '5000.00',
          currency: 'USD',
        });
      }),
    );

    renderTransfer();

    // Sergio's USD account is the source; María's is the destination.
    expect(await screen.findByLabelText('5000.00 USD')).toBeInTheDocument();
    expect(screen.getByText('María · USD')).toBeInTheDocument();

    await waitFor(() => {
      expect(asked).toContain(SERGIO_USD);
    });
    expect(asked).not.toContain(MARIA_USD);

    // One figure on screen, not two: the destination card is the account and
    // nothing else — no shimmer stuck forever, and no note explaining an
    // absence the reader never asked about.
    expect(document.querySelectorAll('[data-slot="money"]')).toHaveLength(1);
  });

  it("fills the destination in from the entry's own response once the money lands", async () => {
    server.use(
      http.get('*/v1/accounts/:accountId/balance', ({ params }) => {
        const accountId = String(params.accountId);
        if (!accountId.startsWith('customer:sergio:')) {
          return problemResponse(403, {
            type: '/errors/403',
            title: 'Forbidden',
            detail: 'The account does not exist or does not belong to you',
            instance: `/v1/accounts/${accountId}/balance`,
            traceId: 'trace-forbidden',
          });
        }
        return HttpResponse.json({
          accountId,
          balance: '5000.00',
          currency: 'USD',
        });
      }),
      http.post('*/v1/transfers', () =>
        HttpResponse.json(
          {
            entryId: ENTRY_ID,
            postedAt: '2026-08-25T12:00:00.000Z',
            amount: { amount: '250.00', currency: 'USD' },
            balances: AFTER,
            replayed: false,
          },
          { status: 201 },
        ),
      ),
    );

    renderTransfer();

    await userEvent.type(screen.getByLabelText('Amount'), '250.00');
    await userEvent.click(screen.getByRole('button', { name: 'Send transfer' }));

    // The response names the balance of every account the entry touched, so a
    // figure the screen was never allowed to read arrives anyway — from the
    // ledger, about a movement the caller just made.
    expect(
      await screen.findByLabelText(`${AFTER[MARIA_USD]} USD`),
    ).toBeInTheDocument();
  });

  // The entry touched two accounts and the ledger reported both. Only one of
  // them is ours to open — linking to the other offers a door that answers 403.
  it('offers a statement link only for the leg the caller owns', async () => {
    ledgerWithIdempotency();
    renderTransfer();

    await userEvent.type(screen.getByLabelText('Amount'), '250.00');
    await userEvent.click(screen.getByRole('button', { name: 'Send transfer' }));

    await screen.findByTestId('transfer-receipt');

    const links = screen.getAllByRole('link', { name: /statement$/ });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(/Sergio/);

    // The counterparty's balance is still shown — the ledger returned it — but
    // there is nothing to click through to.
    expect(
      screen.queryByRole('link', { name: /María · USD statement/ }),
    ).not.toBeInTheDocument();
  });
});
