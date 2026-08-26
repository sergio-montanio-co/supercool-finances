// String-only helpers. Nothing here parses money into a number, because a
// float cannot hold "0.1" and a ledger that rounds is a ledger that loses
// money. Grouping and splitting are text operations on the exact API string.

export interface SplitAmount {
  sign: '-' | '';
  integer: string;
  fraction: string;
}

export function splitAmount(amount: string): SplitAmount {
  const sign = amount.startsWith('-') ? '-' : '';
  const unsigned = sign ? amount.slice(1) : amount;
  const [integer = '0', fraction = ''] = unsigned.split('.');
  return { sign, integer, fraction };
}

// Thousands separators inserted into the digits. No rounding, no maths.
export function groupDigits(integer: string): string {
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// The exact value, only easier to read. Same digits, in the same order.
export function formatExact(amount: string, group = true): string {
  const { sign, integer, fraction } = splitAmount(amount);
  const head = group ? groupDigits(integer) : integer;
  return `${sign}${head}${fraction ? `.${fraction}` : ''}`;
}

export function decimalPlaces(amount: string): number {
  return splitAmount(amount).fraction.length;
}

// "1234.56" -> "0.00". A roll-up that starts here lands on a figure the same
// width as the one it started at, so nothing on the card reflows mid-count.
export function zeroLike(amount: string): string {
  const places = decimalPlaces(amount);
  return places > 0 ? `0.${'0'.repeat(places)}` : '0';
}

export function isNegative(amount: string): boolean {
  return amount.trimStart().startsWith('-');
}
