export abstract class DomainError extends Error {
    abstract readonly code: string;

    constructor(
        message: string,
        readonly details: Record<string, unknown> = {},
    ) {
        super(message);
        this.name = new.target.name;
        Object.setPrototypeOf(this, new.target.prototype);
    }
}