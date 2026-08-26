import { http, HttpResponse } from 'msw';

// Defaults every test can rely on. Anything a single test needs to be
// different, it overrides with `server.use(...)`.
export const handlers = [
  http.post('*/v1/auth/tokens', async ({ request }) => {
    const body = (await request.json()) as { subject: string };
    return HttpResponse.json(
      {
        accessToken: `token-for-${body.subject}`,
        expiresIn: 900,
        tokenType: 'Bearer',
      },
      { status: 201 },
    );
  }),
];

// A problem+json response shaped exactly like the API's.
export function problemResponse(
  status: number,
  problem: Record<string, unknown>,
): Response {
  return HttpResponse.json(
    { status, ...problem },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}
