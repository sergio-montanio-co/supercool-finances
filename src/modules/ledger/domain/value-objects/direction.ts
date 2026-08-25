export const Direction = {
    CREDIT: 'CREDIT',
    DEBIT: 'DEBIT',
}

export type Direction = typeof Direction[keyof typeof Direction];

export function isDirection(value: unknown): value is Direction {
    return value === Direction.CREDIT || value === Direction.DEBIT;
}

/**
 * Useful function to get the opposite direction of a given direction.
 */
export function oppositeOf(direction: Direction): Direction {
    return direction === Direction.CREDIT ? Direction.DEBIT : Direction.CREDIT;
}