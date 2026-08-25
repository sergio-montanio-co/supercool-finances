const DECIMAL_PATTERN = /^(-)?(\d+)(?:\.(\d+))?$/;

export class InvalidDecimalError extends Error {
    constructor(
        readonly value: string,
        readonly reason: string,
    ) {
        super(`Invalid decimal "${value}": ${reason}`);
        this.name = 'InvalidDecimalError';
    }
}

export function powerOfTen(exponent: number): bigint {
    if (!Number.isInteger(exponent) || exponent < 0) {
        throw new Error(`powerOfTen requires a non-negative integer exponent, got ${exponent}`);
    }
    return 10n ** BigInt(exponent);
}

/**
 * Converts a decimal in text to a scaled integer representation.
 */
export function parseScaledDecimal(value: string, scale: number): bigint {
    const match = DECIMAL_PATTERN.exec(value.trim());
    if (!match) {
        throw new InvalidDecimalError(
            value,
            'expected a plan decimal such as "100.00" (no thousands separators, no exponent notation'
        )
    }

    const [, sign, whole, fraction = ''] = match;
    if(fraction.length > scale) {
        throw new InvalidDecimalError(
            value,
            `at most ${scale} decimal place(s) allowed, received ${fraction.length}`,
        );
    }

    const digits = whole + fraction.padEnd(scale, '0');
    const magnitude = BigInt(digits);

    return sign ? -magnitude : magnitude;
}

/**
 * Inverse of parseScaledDecimal
 */
export function formatScaledDecimal(scaledValue: bigint, scale: number): string {
    const isNegative = scaledValue < 0n;
    const absoluteValue = isNegative ? -scaledValue : scaledValue;
    const prefix = isNegative ? '-' : '';

    if (scale === 0) return `${prefix}${absoluteValue.toString()}`;

    const digits = absoluteValue.toString().padStart(scale + 1, '0');
    return `${prefix}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
}


/**
 * Architectual decision: I'll be dividing with half-even rounding
 * draws go to the nearest even number. Avoiding acumulating rounding
 * errors over millions of transactions.
 */
export function divideWithHalfEven(numerator: bigint, denominator: bigint): bigint {
    if (denominator === 0n) throw new Error('Division by zero');

    const negative = numerator < 0n !== denominator < 0n;
    const absNumerator = numerator < 0n ? -numerator : numerator;
    const absDenominator = denominator < 0n ? -denominator : denominator;

    const quotient = absNumerator / absDenominator;
    const remainder = absNumerator % absDenominator;
    const twiceRemainder = remainder * 2n;

    let result = quotient;
    if (twiceRemainder > absDenominator) {
        result = quotient + 1n;
    } else if (twiceRemainder === absDenominator && quotient % 2n === 1n) {
        result = quotient + 1n;
    }

    return negative ? -result : result;
}