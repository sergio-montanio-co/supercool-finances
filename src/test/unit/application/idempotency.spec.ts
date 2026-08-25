import { requestHash } from '@/modules/ledger/application/idempotency';

/**
 * The hash is what lets the same key with a different payload be refused. If
 * it were sensitive to key order, a client that serialises its JSON
 * differently between a call and its retry would be told its request changed —
 * and a genuine retry would be rejected as a conflict.
 */
describe('requestHash', () => {
  it('is stable across property order', () => {
    expect(requestHash({ a: 1, b: 2 })).toBe(requestHash({ b: 2, a: 1 }));
  });

  it('is stable across nested property order', () => {
    expect(requestHash({ outer: { a: 1, b: 2 }, z: 3 })).toBe(
      requestHash({ z: 3, outer: { b: 2, a: 1 } }),
    );
  });

  it('changes when a value changes', () => {
    expect(requestHash({ amount: '10.00' })).not.toBe(
      requestHash({ amount: '10.01' }),
    );
  });

  it('treats an absent property and an undefined one as the same request', () => {
    expect(requestHash({ a: 1, reference: undefined })).toBe(
      requestHash({ a: 1 }),
    );
  });

  it('does not confuse an array with the object of its indices', () => {
    expect(requestHash(['a', 'b'])).not.toBe(requestHash({ 0: 'a', 1: 'b' }));
  });

  it('preserves array order, which is meaningful', () => {
    expect(requestHash(['a', 'b'])).not.toBe(requestHash(['b', 'a']));
  });
});
