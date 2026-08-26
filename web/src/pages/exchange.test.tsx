import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppProviders } from '@/app';
import { ExchangePage } from '@/pages/exchange';
import { server } from '@/test/msw/server';

const SERGIO_USD = 'customer:sergio:USD';
const SERGIO_MXN = 'customer:sergio:MXN';

const BASE = Date.parse('2026-08-25T12:00:00.000Z');
const TTL_SECONDS = 120;
const RATE = '17.05000000';

// The clock every Date.now() in the app reads. Moving it is how this suite
// simulates time passing — including the kind that passes while a tab is
// asleep and no frames are drawn at all.
let clock = BASE;

// requestAnimationFrame, drained by hand. Nothing advances unless a test says
// so, which is what lets the assertions below be about a single frame rather
// than about however many frames happened to fire.
let frames: FrameRequestCallback[] = [];

async function drawOneFrame(): Promise<void> {
  const queued = frames;
  frames = [];
  await act(async () => {
    for (const callback of queued) callback(clock - BASE);
    await Promise.resolve();
  });
}

function signInAsSergio(): void {
  sessionStorage.setItem(
    'supercool.auth',
    JSON.stringify({
      subject: 'user-sergio',
      token: 'jwt-sergio',
      expiresAt: clock + 900_000,
    }),
  );
}

function quoteAt(issuedAt: number) {
  return {
    quoteId: 'aaaaaaaa-0000-4000-8000-000000000001',
    fromCurrency: 'USD',
    toCurrency: 'MXN',
    rate: RATE,
    quotedAt: new Date(issuedAt).toISOString(),
    expiresAt: new Date(issuedAt + TTL_SECONDS * 1000).toISOString(),
    expiresInSeconds: TTL_SECONDS,
  };
}

function renderExchange() {
  return render(
    <AppProviders>
      <MemoryRouter>
        <ExchangePage />
      </MemoryRouter>
    </AppProviders>,
  );
}

// Gets the screen to the point where a live quote is on it.
async function quoteFor(amount: string): Promise<void> {
  renderExchange();
  await userEvent.type(screen.getByLabelText('Amount'), amount);
  await userEvent.click(screen.getByRole('button', { name: 'Get a rate' }));
  await screen.findByRole('timer');
}

describe('exchange — the quote countdown', () => {
  beforeEach(() => {
    clock = BASE;
    frames = [];

    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);

    signInAsSergio();

    server.use(
      http.post('*/v1/quotes', () => HttpResponse.json(quoteAt(clock), { status: 201 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads its remaining life from expiresAt, not from how many frames have gone by', async () => {
    await quoteFor('400.00');

    expect(screen.getByRole('timer')).toHaveAttribute(
      'aria-label',
      '120 seconds left on this quote',
    );

    // Ninety seconds pass with the tab asleep: the wall clock moves, and
    // exactly one frame is drawn on the way back. A counter decremented per
    // tick would still be reading about 120 here.
    clock = BASE + 90_000;
    await drawOneFrame();

    expect(screen.getByRole('timer')).toHaveAttribute(
      'aria-label',
      '30 seconds left on this quote',
    );
  });

  it('disables confirm once the quote is past its expiry', async () => {
    await quoteFor('400.00');

    const confirm = screen.getByRole('button', {
      name: 'Confirm at this rate',
    });
    expect(confirm).toBeEnabled();

    clock = BASE + TTL_SECONDS * 1000 + 1;
    await drawOneFrame();

    const expired = screen.getByRole('button', { name: 'Rate expired' });
    expect(expired).toBeDisabled();
    expect(screen.getByText('Expired')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveAttribute(
      'aria-label',
      'Quote expired',
    );
  });

  it('previews in minor units and lands on the figure the ledger returns', async () => {
    let received: string | null = null;

    server.use(
      http.post('*/v1/transfers/fx', async ({ request }) => {
        const body = (await request.json()) as { fromAmount: { amount: string } };
        // 400.00 USD at 17.05 is 6820.00 MXN exactly — the same arithmetic the
        // preview did, done on the other side of the wire.
        received = '6820.00';
        return HttpResponse.json(
          {
            entryId: '22222222-2222-4222-8222-222222222222',
            postedAt: new Date(clock).toISOString(),
            sent: { amount: body.fromAmount.amount, currency: 'USD' },
            received: { amount: received, currency: 'MXN' },
            rate: RATE,
            quoteId: quoteAt(BASE).quoteId,
            // Deliberately not equal to `received`: the assertion below is
            // about the figure the exchange returned, not the balance it
            // happened to leave behind.
            balances: { [SERGIO_USD]: '4600.00', [SERGIO_MXN]: '13640.00' },
            replayed: false,
          },
          { status: 201 },
        );
      }),
    );

    await quoteFor('400.00');

    // The estimate, computed locally in BigInt while the quote is alive.
    expect(screen.getByText('6,820.00 MXN')).toBeInTheDocument();
    expect(
      screen.getByText('Estimate — not the settled figure'),
    ).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm at this rate' }),
    );

    // The authoritative figure, and it matches what the preview promised — so
    // the receipt carries no drift note.
    expect(await screen.findByLabelText('6820.00 MXN')).toBeInTheDocument();
    expect(received).toBe('6820.00');
    expect(screen.queryByText(/The estimate said/)).not.toBeInTheDocument();
  });

  // The drift note accuses the ledger of settling on something other than what
  // the screen promised. Editing the amount afterwards must not make it appear.
  it('judges the receipt against the estimate that was on screen, not a later one', async () => {
    server.use(
      http.post('*/v1/transfers/fx', async ({ request }) => {
        const body = (await request.json()) as {
          fromAmount: { amount: string };
        };
        return HttpResponse.json(
          {
            entryId: '33333333-3333-4333-8333-333333333333',
            postedAt: new Date(clock).toISOString(),
            sent: { amount: body.fromAmount.amount, currency: 'USD' },
            received: { amount: '6820.00', currency: 'MXN' },
            rate: RATE,
            quoteId: quoteAt(BASE).quoteId,
            balances: { [SERGIO_USD]: '4600.00', [SERGIO_MXN]: '13640.00' },
            replayed: false,
          },
          { status: 201 },
        );
      }),
    );

    await quoteFor('400.00');
    await userEvent.click(
      screen.getByRole('button', { name: 'Confirm at this rate' }),
    );
    await screen.findByLabelText('6820.00 MXN');

    // A different amount in the box. Nothing was re-posted; the receipt still
    // describes the 400.00 that settled, and 1000.00 would have previewed at
    // 17,050.00 — enough to fabricate a drift note if it were recomputed.
    await userEvent.clear(screen.getByLabelText('Amount'));
    await userEvent.type(screen.getByLabelText('Amount'), '1000.00');

    expect(screen.queryByText(/The estimate said/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('6820.00 MXN')).toBeInTheDocument();
  });
});
