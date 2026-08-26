import { networkProblem, ProblemError } from './problem';
import { getAccessToken } from './token-store';

// Relative on purpose. The API sends no CORS headers, so the browser reaches
// it through the Vite proxy; an absolute URL would work nowhere.
export const API_BASE = '/v1';

export const IDEMPOTENCY_KEY_MIN = 8;
export const IDEMPOTENCY_KEY_MAX = 200;

export type QueryValue = string | number | boolean | undefined;

export interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  query?: Record<string, QueryValue>;
  // Required by the API on every write.
  idempotencyKey?: string;
  // Only POST /v1/auth/tokens is reachable without a bearer token.
  anonymous?: boolean;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${API_BASE}${path}`;
  if (!query) return url;

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${url}?${qs}` : url;
}

function assertIdempotencyKey(key: string): void {
  if (key.length < IDEMPOTENCY_KEY_MIN || key.length > IDEMPOTENCY_KEY_MAX) {
    throw new Error(
      `Idempotency-Key must be ${String(IDEMPOTENCY_KEY_MIN)}–${String(
        IDEMPOTENCY_KEY_MAX,
      )} characters, got ${String(key.length)}`,
    );
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, query, idempotencyKey, anonymous } = options;

  const headers = new Headers({ Accept: 'application/json' });
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  if (!anonymous) {
    const token = getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  if (idempotencyKey !== undefined) {
    assertIdempotencyKey(idempotencyKey);
    headers.set('Idempotency-Key', idempotencyKey);
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: options.signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw networkProblem(cause);
  }

  if (!response.ok) throw await ProblemError.fromResponse(response);

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  return (text.length > 0 ? (JSON.parse(text) as T) : (undefined as T));
}
