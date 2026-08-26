import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { getAccessToken } from '@/lib/api/token-store';
import { SignInPage } from '@/pages/sign-in';
import { problemResponse } from '@/test/msw/handlers';
import { server } from '@/test/msw/server';

function renderSignIn() {
  return render(
    <AppProviders>
      <MemoryRouter initialEntries={['/sign-in']}>
        <Routes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/" element={<p>signed in</p>} />
        </Routes>
      </MemoryRouter>
    </AppProviders>,
  );
}

describe('sign-in', () => {
  it('mints a token for the chosen subject and keeps it', async () => {
    const subjects: string[] = [];
    server.use(
      http.post('*/v1/auth/tokens', async ({ request }) => {
        const body = (await request.json()) as { subject: string };
        subjects.push(body.subject);
        return HttpResponse.json(
          {
            accessToken: 'jwt-sergio',
            expiresIn: 900,
            tokenType: 'Bearer',
          },
          { status: 201 },
        );
      }),
    );

    renderSignIn();
    await userEvent.click(
      screen.getByRole('button', { name: 'Sign in as Sergio' }),
    );

    // The token subject is what the ownership guard compares against, so it
    // must be the seeded owner id, not the display name.
    await waitFor(() => {
      expect(subjects).toEqual(['user-sergio']);
    });

    await waitFor(() => {
      expect(getAccessToken()).toBe('jwt-sergio');
    });

    const stored = JSON.parse(
      sessionStorage.getItem('supercool.auth') ?? '{}',
    ) as { subject?: string; token?: string; expiresAt?: number };

    expect(stored.subject).toBe('user-sergio');
    expect(stored.token).toBe('jwt-sergio');
    expect(stored.expiresAt).toBeGreaterThan(Date.now());

    expect(await screen.findByText('signed in')).toBeInTheDocument();
  });

  it('offers exactly the three seeded identities and no password field', () => {
    renderSignIn();

    expect(screen.getByRole('button', { name: 'Sign in as Sergio' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in as María' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in as Merchant' })).toBeInTheDocument();
    expect(document.querySelector('input[type="password"]')).toBeNull();
  });

  it('explains a refused token as demo mode being off, not as a broken app', async () => {
    server.use(
      http.post('*/v1/auth/tokens', () =>
        problemResponse(403, {
          type: '/errors/403',
          title: 'Forbidden',
          detail: 'Token issuance is disabled',
          instance: '/v1/auth/tokens',
          traceId: 'trace-demo-off',
        }),
      ),
    );

    renderSignIn();
    await userEvent.click(
      screen.getByRole('button', { name: /Sign in as Sergio/ }),
    );

    // The one route that only answers in demo mode, answering — which is how
    // the rest of the app learns to stop offering the demo-only controls.
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveTextContent(/DEMO_MODE/);
    expect(notice).toHaveTextContent(/refused to issue a token/);
    expect(getAccessToken()).toBeNull();
  });
});
