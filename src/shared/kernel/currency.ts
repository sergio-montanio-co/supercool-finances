/**
 * Thrown by {@link Currency.fromCode} for a code outside the registry.
 *
 * @public part of the kernel's contract: callers catch this to tell an
 * unsupported currency apart from other failures.
 */
export class UnsupportedCurrencyError extends Error {
    constructor(readonly code: string) {
        super(`Unsupported currency: ${code}`);
        this.name = 'UnsupportedCurrencyError';
    }
}

export class Currency {
    private static readonly REGISTRY: ReadonlyMap<string, number> = new Map([
        ['USD', 2],
        ['MXN', 2],
        ['EUR', 2],
        ['GBP', 2],
        ['JPY', 0],
    ]);

    private static readonly CACHE = new Map<string, Currency>();

    private constructor(
        readonly code: string,
        readonly decimalPlaces: number
    ) {
        Object.freeze(this);
    }

    static fromCode(code: string): Currency {
        const normalizedCode = code.trim().toUpperCase();

        const cachedCurrency = this.CACHE.get(normalizedCode);
        if (cachedCurrency) return cachedCurrency;

        const exponent = this.REGISTRY.get(normalizedCode);
        if (exponent === undefined) throw new UnsupportedCurrencyError(normalizedCode);

        const currency = new Currency(normalizedCode, exponent);
        this.CACHE.set(normalizedCode, currency);
        return currency;
    }

    static supportedCurrencies(): string[] {
        return [...Currency.REGISTRY.keys()];
    }

    equals = (other: Currency): boolean => {
        return this.code === other.code;
    }

    toString = (): string => {
        return this.code;
    }
}