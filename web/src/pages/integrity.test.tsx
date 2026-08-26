import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { IntegrityPage } from '@/pages/integrity';
import type { Reconciliation, TamperResult } from '@/lib/api/types';
import { observeTokenIssuance } from '@/lib/demo-mode';
import { server } from '@/test/msw/server';

const SERGIO_USD = 'customer:sergio:USD';

const BALANCED: Reconciliation = {
  status: 'BALANCED',
  counts: { entries: 12, postings: 26, accounts: 8 },
  trialBalance: [
    {
      currency: 'USD',
      debits: '1500.00',
      credits: '1500.00',
      difference: '0.00',
      balanced: true,
    },
  ],
  balanceDiscrepancies: [],
  chain: { entriesVerified: 12, breaks: [] },
  fxPosition: [],
  breakCount: 0,
};

const AFTER_TAMPER: Reconciliation = {
  ...BALANCED,
  status: 'BREAKS_FOUND',
  balanceDiscrepancies: [
    {
      accountId: SERGIO_USD,
      currency: 'USD',
      materialised: '300.00',
      recomputed: '250.00',
      difference: '50.00',
    },
  ],
  breakCount: 1,
};

const NOTE =
  'Added 50.00 USD to the stored balance of customer:sergio:USD without a posting to justify it.';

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

function renderIntegrity() {
  return render(
    <AppProviders>
      <MemoryRouter>
        <IntegrityPage />
      </MemoryRouter>
    </AppProviders>,
  );
}

describe('integrity — the chaos controls', () => {
  beforeEach(() => {
    signInAsSergio();
    // The entry pickers read the identity's own accounts; this test aims at an
    // account, so there is nothing for them to offer.
    server.use(
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json([]),
      ),
    );
  });

  it('re-reads the whole book after a tamper and reports what it found', async () => {
    const reads: number[] = [];
    let tampered: { kind: string; target: string } | null = null;

    server.use(
      http.get('*/v1/reconciliation', () => {
        reads.push(reads.length);
        return HttpResponse.json(reads.length === 1 ? BALANCED : AFTER_TAMPER);
      }),
      http.post('*/v1/demo/tamper', async ({ request }) => {
        tampered = (await request.json()) as { kind: string; target: string };
        const result: TamperResult = {
          kind: 'EDIT_BALANCE',
          target: SERGIO_USD,
          note: NOTE,
        };
        return HttpResponse.json(result);
      }),
    );

    renderIntegrity();

    // The book is sound before anything is done to it.
    const verdict = await screen.findByRole('status');
    expect(within(verdict).getByText('Balanced')).toBeInTheDocument();
    expect(screen.getAllByText('Clean')).toHaveLength(3);
    expect(reads).toHaveLength(1);

    await userEvent.click(
      screen.getByRole('button', { name: 'Edit a stored balance' }),
    );

    // The dialog says what it will break before it breaks anything.
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/without writing a posting to justify it/),
    ).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Break it' }));

    expect(tampered).toEqual({ kind: 'EDIT_BALANCE', target: SERGIO_USD });

    // The tamper invalidates the report, so the page asks again by itself.
    await waitFor(() => {
      expect(reads).toHaveLength(2);
    });

    // The API's own words are echoed above the report, so the sections below
    // are read against a stated expectation rather than a guess.
    expect(await screen.findByText(NOTE)).toBeInTheDocument();
    expect(
      screen.getByText(/Balance discrepancies\. The journal is untouched/),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Breaks found')).toBeInTheDocument();
    });

    // And the check that was supposed to catch it, did.
    expect(screen.getByLabelText('300.00 USD')).toBeInTheDocument();
    expect(screen.getByLabelText('250.00 USD')).toBeInTheDocument();
    expect(screen.getByText('1 break')).toBeInTheDocument();
  });

  it('does not offer to repair the book it just broke', async () => {
    server.use(
      http.get('*/v1/reconciliation', () => HttpResponse.json(BALANCED)),
    );

    renderIntegrity();
    await screen.findByRole('status');

    expect(
      screen.getByText(/make reset && make migrate && make seed/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /repair|fix|restore/i }),
    ).not.toBeInTheDocument();
  });
});

// `GET /v1/reconciliation` is an audit endpoint, not a demo one: it is
// registered whatever DEMO_MODE says and needs only the `ledger:audit` scope.
// `POST /v1/demo/tamper` is the opposite — with demo mode off its controller is
// never registered, so the route is absent rather than refusing.
describe('integrity — with demo mode off', () => {
  beforeEach(() => {
    signInAsSergio();
    server.use(
      http.get('*/v1/accounts/:accountId/statement', () =>
        HttpResponse.json([]),
      ),
      http.get('*/v1/reconciliation', () => HttpResponse.json(BALANCED)),
    );
    // What a refused `POST /v1/auth/tokens` tells the app.
    observeTokenIssuance(false);
  });

  it('keeps the report and drops the controls that have no route behind them', async () => {
    renderIntegrity();

    const verdict = await screen.findByRole('status');
    expect(within(verdict).getByText('Balanced')).toBeInTheDocument();
    expect(screen.getAllByText('Clean')).toHaveLength(3);

    for (const label of [
      'Edit a stored balance',
      'Edit a posting',
      'Delete an entry',
    ]) {
      expect(
        screen.queryByRole('button', { name: label }),
      ).not.toBeInTheDocument();
    }

    expect(screen.getByText(/is not registered when/)).toBeInTheDocument();
    // No point telling anyone how to reset a book nothing here can break.
    expect(
      screen.queryByText(/make reset && make migrate && make seed/),
    ).not.toBeInTheDocument();
  });
});
