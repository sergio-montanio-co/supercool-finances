import type { Currency } from './api/types';
import { decimalPlacesOf } from './currency';
import { divideHalfEven, powerOfTen, toMinorUnits, fromMinorUnits } from './minor-units';

// The estimate shown beside a live quote. It exists so the screen can answer
// "roughly how much do I get" without spending the quote, and it is labelled
// as an estimate everywhere it appears — the API's `received` is the only
// number that ever settles anything.
//
// Even so, the arithmetic is exact. It is a transcription of `Money.convertTo`
// in `src/shared/kernel/money.ts`: integer minor units, one division, half-even
// at the end. In floating point the preview would sit a cent away from the
// receipt on values where the rounding is decided by the eighth decimal of the
// rate, and a preview that contradicts the receipt is worse than none.

// `ExchangeRate.SCALE` on the API side. Rates arrive with exactly this many
// decimal places.
export const RATE_SCALE = 8;

export function previewConversion(
  amount: string,
  rate: string,
  from: Currency,
  to: Currency,
): string | null {
  const fromScale = decimalPlacesOf(from);
  const toScale = decimalPlacesOf(to);

  const minorUnits = toMinorUnits(amount, fromScale);
  const scaledRate = toMinorUnits(rate, RATE_SCALE);
  if (minorUnits === null || scaledRate === null || scaledRate <= 0n) {
    return null;
  }

  // Scale up into the target's minor units first and divide once at the end,
  // so there is exactly one rounding step — the same one the ledger takes.
  const numerator = minorUnits * scaledRate * powerOfTen(toScale);
  const denominator = powerOfTen(fromScale + RATE_SCALE);

  return fromMinorUnits(divideHalfEven(numerator, denominator), toScale);
}
