// The amount field holds a decimal STRING and nothing here parses it. A number
// input would hand back a float, and the float is where the cent goes missing.

// The API's own ceiling: ^\d{1,15}(\.\d{1,8})?$
const MAX_INTEGER_DIGITS = 15;

// Matches a value that is still being typed. "", "1" and "1." are all on the
// way to something the ledger accepts; "1.234" on a two-place currency is not.
function partial(scale: number): RegExp {
  return scale === 0
    ? new RegExp(`^\\d{0,${String(MAX_INTEGER_DIGITS)}}$`)
    : new RegExp(
        `^\\d{0,${String(MAX_INTEGER_DIGITS)}}(\\.\\d{0,${String(scale)}})?$`,
      );
}

export function acceptsDecimal(value: string, scale: number): boolean {
  return partial(scale).test(value);
}

// What the field shows after an edit: the edit if the currency can hold it,
// otherwise the value it already had. Refusing the whole keystroke rather than
// truncating it means no digit is dropped out from under the caret.
export function applyDecimalEdit(
  next: string,
  previous: string,
  scale: number,
): string {
  return acceptsDecimal(next, scale) ? next : previous;
}

// "1." and ".5" are reachable while typing and rejected by the API. Settle them
// on blur, and again before the request goes out.
export function normaliseDecimal(value: string, scale: number): string {
  const trimmed = value.trim();
  const leading = trimmed.startsWith('.') ? `0${trimmed}` : trimmed;
  const settled = leading.endsWith('.') ? leading.slice(0, -1) : leading;
  return acceptsDecimal(settled, scale) && settled !== '' ? settled : '';
}

// Switching to a currency with fewer places must not leave a value the ledger
// would refuse. Truncate, never round: rounding here would invent money.
export function clampToScale(value: string, scale: number): string {
  if (acceptsDecimal(value, scale)) return value;
  const [integer = '', fraction = ''] = value.split('.');
  return scale === 0 ? integer : `${integer}.${fraction.slice(0, scale)}`;
}

// Positive without parsing: the input already guarantees digits and at most one
// dot, so any non-zero digit means the amount is above zero.
export function isPositiveDecimal(value: string): boolean {
  return /[1-9]/.test(value);
}
