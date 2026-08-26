let accessToken: string | null = null;

// The bearer token lives here as well as in React state. Query and mutation
// functions run outside the component tree, and threading a token through
// every one of them would put auth plumbing in every call site.
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}
