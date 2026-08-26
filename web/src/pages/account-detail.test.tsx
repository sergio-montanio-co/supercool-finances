import { render, screen } from '@testing-library/react';
import { http } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { AccountDetailPage } from '@/pages/account-detail';
import { problemResponse } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

const SERGIO_USD = 'customer:sergio:USD';

function signInAsMaria(): void {
  sessionStorage.setItem(
    'supercool.auth',
    JSON.stringify({
      subject: 'user-maria',
      token: 'jwt-maria',
      expiresAt: Date.now() + 900_000,
    }),
  );
}

function renderAt(accountId: string) {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={[`/accounts/${encodeURIComponent(accountId)}`]}>
        <Routes>
          <Route path="/accounts/:accountId" element={<AccountDetailPage />} />
        </Routes>
      </MemoryRouter>
    </AppProviders>,
  );
}

// The URL is editable and the identity switcher exists, so this page can be
// asked for an account the caller cannot read. It must explain the refusal
// once, not print the raw message on every panel that tried to load.
describe('account detail — an account that is not yours', () => {
  beforeEach(() => {
    signInAsMaria();
  });

  it('explains the ownership guard instead of showing a bare refusal', async () => {
    const forbidden = () =>
      problemResponse(403, {
        type: '/errors/forbidden',
        title: 'Forbidden',
        detail: 'The account does not exist or does not belong to you',
        instance: `/v1/accounts/${SERGIO_USD}/balance`,
        traceId: 'trace-403',
      });

    server.use(
      http.get('*/v1/accounts/:accountId/balance', forbidden),
      http.get('*/v1/accounts/:accountId/statement', forbidden),
    );

    renderAt(SERGIO_USD);

    expect(await screen.findByTestId('read-refusal')).toBeInTheDocument();
    expect(
      screen.getByText(/nobody can enumerate the bank one id at a time/i),
    ).toBeInTheDocument();

    // Said once. The statement panel does not get to repeat it, and the
    // global toast stays out of a refusal the page already explained.
    expect(
      screen.queryByText('The statement could not be read.'),
    ).not.toBeInTheDocument();
    expect(screen.queryAllByText(/does not belong to you/i)).toHaveLength(0);
  });

  // Same status, opposite meaning. Telling Sergio his own account is not his
  // would send him looking for a permissions bug that is not there.
  it('reads the same refusal on your own account as missing demo data', async () => {
    sessionStorage.setItem(
      'supercool.auth',
      JSON.stringify({
        subject: 'user-sergio',
        token: 'jwt-sergio',
        expiresAt: Date.now() + 900_000,
      }),
    );

    const forbidden = () =>
      problemResponse(403, {
        type: '/errors/forbidden',
        title: 'Forbidden',
        detail: 'The account does not exist or does not belong to you',
        instance: `/v1/accounts/${SERGIO_USD}/balance`,
        traceId: 'trace-403',
      });

    server.use(
      http.get('*/v1/accounts/:accountId/balance', forbidden),
      http.get('*/v1/accounts/:accountId/statement', forbidden),
    );

    renderAt(SERGIO_USD);

    expect(await screen.findByTestId('read-refusal')).toBeInTheDocument();
    expect(screen.getByText(/make seed/)).toBeInTheDocument();
    expect(screen.queryByText(/not this identity/i)).not.toBeInTheDocument();
  });
});
