import { ProblemError } from './api/problem';

export type RefusalKind = 'UNREACHABLE' | 'NOT_SEEDED' | 'NOT_YOURS' | 'OTHER';

export interface Refusal {
  kind: RefusalKind;
  headline: string;
  detail: string;
}

// Why a balance read failed, in words the reader can act on. "Unavailable" and
// nothing else is the same sin as a silent catch: it hides which of four very
// different things went wrong.
//
// The ownership guard answers 403 both for an account that belongs to someone
// else and for one that is not there at all — deliberately, so nobody can
// enumerate the bank. That makes the caller's own directory the only thing
// that can tell the two apart here.
export function readRefusal(
  error: unknown,
  accountId: string,
  ownedIds: ReadonlySet<string>,
): Refusal {
  if (error instanceof ProblemError && error.status === 0) {
    return {
      kind: 'UNREACHABLE',
      headline: 'The ledger did not answer',
      detail:
        'Nothing is serving the API. Start it with `yarn start:dev` and check it is on the port the Vite proxy points at.',
    };
  }

  if (error instanceof ProblemError && error.status === 403) {
    if (ownedIds.has(accountId)) {
      return {
        kind: 'NOT_SEEDED',
        headline: 'This account is not in the ledger',
        detail:
          'It is one of this identity’s accounts, so the refusal is almost certainly a database with no demo data in it. Run `make seed`.',
      };
    }
    return {
      kind: 'NOT_YOURS',
      headline: 'The ledger refused to open this account',
      detail:
        'It is not this identity’s. The guard answers the same way for an account that does not exist, so that nobody can enumerate the bank one id at a time.',
    };
  }

  if (error instanceof ProblemError) {
    return { kind: 'OTHER', headline: error.title, detail: error.detail ?? '' };
  }

  return {
    kind: 'OTHER',
    headline: 'The balance could not be read',
    detail: error instanceof Error ? error.message : '',
  };
}
