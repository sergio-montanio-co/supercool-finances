import { describe, expect, it } from 'vitest';

import { previewConversion } from './fx-preview';

// The rate the seeded demo prices USD/MXN at, to all eight places.
const USD_MXN = '17.05000000';

describe('previewConversion', () => {
  it('converts through integer minor units, not floating point', () => {
    expect(previewConversion('400.00', USD_MXN, 'USD', 'MXN')).toBe('6820.00');
  });

  // 0.1 and 0.7 have no exact binary representation, so a float implementation
  // drifts here first. 0.07 USD is 7 minor units; 7 x 17.05 = 119.35, and the
  // answer is exactly 1.19 whatever the machine thinks 0.07 is.
  it('holds values a float cannot represent', () => {
    expect(previewConversion('0.07', USD_MXN, 'USD', 'MXN')).toBe('1.19');
    expect(previewConversion('0.10', USD_MXN, 'USD', 'MXN')).toBe('1.70');
  });

  // The API rounds half to even (`divideWithHalfEven`), and these two land
  // exactly on a half. Half-up would return 1.71 and 5.12; half-even returns
  // 1.70 and 5.12, because it breaks the tie towards the even digit in both
  // directions rather than always upwards.
  it('breaks a tie towards even, the way the ledger does', () => {
    expect(previewConversion('0.10', USD_MXN, 'USD', 'MXN')).toBe('1.70');
    expect(previewConversion('0.30', USD_MXN, 'USD', 'MXN')).toBe('5.12');
  });

  it('respects the target currency scale', () => {
    // JPY has no minor unit, so the result carries no decimal point at all.
    expect(previewConversion('10.00', '155.20000000', 'USD', 'JPY')).toBe(
      '1552',
    );
    // ...and coming back the other way it gains two places.
    expect(previewConversion('1552', '0.00644330', 'JPY', 'USD')).toBe('10.00');
  });

  it('refuses input the ledger would refuse rather than rounding it', () => {
    // Three decimals on a two-place currency is a different amount, not this
    // one approximated.
    expect(previewConversion('1.005', USD_MXN, 'USD', 'MXN')).toBeNull();
    expect(previewConversion('', USD_MXN, 'USD', 'MXN')).toBeNull();
    expect(previewConversion('nope', USD_MXN, 'USD', 'MXN')).toBeNull();
    expect(previewConversion('400.00', '0.00000000', 'USD', 'MXN')).toBeNull();
  });

  // A trailing dot is a value on its way to being typed, not a broken one.
  // The preview keeps up rather than blanking between keystrokes.
  it('tolerates a half-typed amount', () => {
    expect(previewConversion('12.', USD_MXN, 'USD', 'MXN')).toBe('204.60');
  });
});
