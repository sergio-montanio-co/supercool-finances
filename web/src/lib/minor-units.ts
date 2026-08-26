// Exact decimal arithmetic on integer minor units, in BigInt. Nothing in this
// file produces a `number`, because a `number` cannot hold "0.1" and a ledger
// client that rounds is a ledger client that disagrees with the ledger.
//
// This is a transcription of the API's decimal kernel
// (`src/shared/kernel/decimal.ts`), which is what makes it safe to compute a
// figure here and expect the API to return the same one.

const DECIMAL = /^(-?)(\d+)(?:\.(\d*))?$/;

export function powerOfTen(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

// Null rather than a thrown error: callers are live previews reading
// half-typed fields, and "not yet a number" is their normal state.
export function toMinorUnits(value: string, scale: number): bigint | null {
  const match = DECIMAL.exec(value.trim());
  if (!match) return null;

  const [, sign, whole = '', fraction = ''] = match;
  // More precision than the unit can hold is a different value, not this one
  // rounded. Refuse it, and let the input be the thing that constrains typing.
  if (fraction.length > scale) return null;

  const units = BigInt(`${whole}${fraction.padEnd(scale, '0')}`);
  return sign === '-' ? -units : units;
}

export function fromMinorUnits(units: bigint, scale: number): string {
  const negative = units < 0n;
  const digits = (negative ? -units : units)
    .toString()
    .padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = scale === 0 ? '' : `.${digits.slice(digits.length - scale)}`;
  return `${negative ? '-' : ''}${whole}${fraction}`;
}

// Banker's rounding, matching `divideWithHalfEven` on the API side. Half-up
// here would drift a preview above the receipt on exactly the values a
// reviewer would think to check.
export function divideHalfEven(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new Error('Division by zero');

  const negative = numerator < 0n !== denominator < 0n;
  const absNumerator = numerator < 0n ? -numerator : numerator;
  const absDenominator = denominator < 0n ? -denominator : denominator;

  const quotient = absNumerator / absDenominator;
  const twiceRemainder = (absNumerator % absDenominator) * 2n;

  let result = quotient;
  if (twiceRemainder > absDenominator) result = quotient + 1n;
  else if (twiceRemainder === absDenominator && quotient % 2n === 1n) {
    result = quotient + 1n;
  }

  return negative ? -result : result;
}

// One whole unit more — 25.00 becomes 26.00, not 25.01. The idempotency
// conflict demo needs a payload difference a viewer can see from across a
// room, and a changed cent is not one.
export function addOneUnit(amount: string, scale: number): string | null {
  const units = toMinorUnits(amount, scale);
  return units === null ? null : fromMinorUnits(units + powerOfTen(scale), scale);
}
