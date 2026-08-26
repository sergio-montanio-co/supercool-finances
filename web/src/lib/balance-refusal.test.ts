import { describe, expect, it } from 'vitest';

import { ProblemError, networkProblem } from '@/lib/api/problem';
import { readRefusal } from '@/lib/balance-refusal';

const MINE = new Set(['customer:sergio:USD']);

const forbidden = () =>
  new ProblemError({
    status: 403,
    type: '/errors/forbidden',
    title: 'Forbidden',
    detail: 'The account does not exist or does not belong to you',
  });

// The guard answers 403 for "not yours" and "not there" alike — on purpose, so
// nobody can enumerate the bank. The caller's own directory is the only thing
// that can tell them apart, and getting it backwards means telling someone
// their own account is not theirs.
describe('readRefusal', () => {
  it('reads a 403 on an account you own as missing demo data', () => {
    const refusal = readRefusal(forbidden(), 'customer:sergio:USD', MINE);

    expect(refusal.kind).toBe('NOT_SEEDED');
    expect(refusal.detail).toContain('make seed');
  });

  it('reads the same 403 on somebody else’s account as a refusal', () => {
    const refusal = readRefusal(forbidden(), 'customer:maria:USD', MINE);

    expect(refusal.kind).toBe('NOT_YOURS');
    expect(refusal.detail).toContain('enumerate');
  });

  it('separates an API that never answered from one that refused', () => {
    const refusal = readRefusal(
      networkProblem(new Error('Failed to fetch')),
      'customer:sergio:USD',
      MINE,
    );

    expect(refusal.kind).toBe('UNREACHABLE');
  });

  it('falls back to what the problem document said', () => {
    const refusal = readRefusal(
      new ProblemError({
        status: 500,
        type: '/errors/ledger-integrity-violation',
        title: 'Ledger integrity violation',
      }),
      'customer:sergio:USD',
      MINE,
    );

    expect(refusal.kind).toBe('OTHER');
    expect(refusal.headline).toBe('Ledger integrity violation');
  });
});
