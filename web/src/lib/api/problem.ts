// RFC 7807 problem details, as the API returns them.
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  traceId: string;
  errors?: Record<string, string[]>;
}

const PROBLEM_MEDIA_TYPE = 'application/problem+json';

// `type` is derived from the domain error code, so it is the stable handle on
// a refusal — the title is prose and the status is shared with a dozen others.
export const PROBLEM_TYPES = {
  insufficientFunds: '/errors/insufficient-funds',
  // Same key, different payload. The one idempotency case everyone forgets:
  // a replay is only a replay if the request is the same request.
  idempotencyConflict: '/errors/idempotency-conflict',
  quoteExpired: '/errors/quote-expired',
  quoteAlreadyUsed: '/errors/quote-already-used',
  unsupportedCurrencyPair: '/errors/unsupported-currency-pair',
} as const;

export function isProblemOfType(error: unknown, type: string): boolean {
  return error instanceof ProblemError && error.type === type;
}

// The domain code the API derived `type` from, put back together. Worth
// showing on a refusal the user is meant to learn from: the code is what the
// contract documents and what they would search for.
export function problemCode(type: string): string | null {
  const slug = type.startsWith('/errors/') ? type.slice('/errors/'.length) : '';
  return /^[a-z][a-z-]*$/.test(slug)
    ? slug.toUpperCase().replace(/-/g, '_')
    : null;
}

// Refusals that are always about one input rather than the request as a whole.
// A "you cannot fund that" belongs next to the amount that was typed; a toast
// would leave the field looking accepted.
const FIELD_PROBLEM_TYPES: ReadonlySet<string> = new Set([
  PROBLEM_TYPES.insufficientFunds,
]);

function isProblemDetails(value: unknown): value is ProblemDetails {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<ProblemDetails>;
  return (
    typeof candidate.title === 'string' && typeof candidate.status === 'number'
  );
}

// Every failed request arrives here. The traceId is the part that matters
// operationally — it is the only handle the user has on a 500.
export class ProblemError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail?: string;
  readonly instance?: string;
  readonly traceId?: string;
  readonly errors?: Record<string, string[]>;

  constructor(problem: Partial<ProblemDetails> & { status: number }) {
    super(problem.detail ?? problem.title ?? `HTTP ${String(problem.status)}`);
    this.name = 'ProblemError';
    this.status = problem.status;
    this.type = problem.type ?? 'about:blank';
    this.title = problem.title ?? `HTTP ${String(problem.status)}`;
    this.detail = problem.detail;
    this.instance = problem.instance;
    this.traceId = problem.traceId;
    this.errors = problem.errors;
  }

  // True when the API named the offending fields, so a form can show them.
  get hasFieldErrors(): boolean {
    return this.errors !== undefined && Object.keys(this.errors).length > 0;
  }

  // True when the failure belongs on an input rather than in a toast, either
  // because the API named the fields or because this refusal only ever means
  // one field is wrong.
  get belongsOnField(): boolean {
    return this.hasFieldErrors || FIELD_PROBLEM_TYPES.has(this.type);
  }

  static async fromResponse(response: Response): Promise<ProblemError> {
    const contentType = response.headers.get('content-type') ?? '';
    const body: unknown = contentType.includes(PROBLEM_MEDIA_TYPE)
      ? await response.json().catch(() => null)
      : await readFallbackBody(response);

    if (isProblemDetails(body)) {
      // The response status wins: the body is documentation, the status is the
      // wire truth, and a mismatch should not make the client believe the body.
      return new ProblemError({ ...body, status: response.status });
    }

    return new ProblemError({
      status: response.status,
      title: response.statusText || `HTTP ${String(response.status)}`,
      detail: typeof body === 'string' && body.length > 0 ? body : undefined,
    });
  }
}

async function readFallbackBody(response: Response): Promise<unknown> {
  const text = await response.text().catch(() => '');
  if (text.trim().startsWith('{')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}

// A transport failure — the request never got an answer at all.
export function networkProblem(cause: unknown): ProblemError {
  return new ProblemError({
    status: 0,
    type: '/errors/network',
    title: 'Cannot reach the ledger',
    detail:
      cause instanceof Error
        ? cause.message
        : 'The request never left the browser.',
  });
}
