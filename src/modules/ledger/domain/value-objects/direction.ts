import { InvalidStoredValueError } from '../errors';

export const Direction = {
  CREDIT: 'CREDIT',
  DEBIT: 'DEBIT',
} as const;

export type Direction = (typeof Direction)[keyof typeof Direction];

export function isDirection(value: unknown): value is Direction {
  return value === Direction.CREDIT || value === Direction.DEBIT;
}

/**
 * Useful function to get the opposite direction of a given direction.
 */
export function oppositeOf(direction: Direction): Direction {
  return direction === Direction.CREDIT ? Direction.DEBIT : Direction.CREDIT;
}

/**
 * Narrows a value that came from outside the domain (a database row, a payload)
 * into a Direction, or refuses it. `isDirection` is the predicate; this is the
 * parser you use at the boundary when you need the value, not the answer.
 */
export function toDirection(value: string): Direction {
  if (isDirection(value)) return value;
  throw new InvalidStoredValueError(
    'postings.direction',
    value,
    Object.values(Direction),
  );
}
