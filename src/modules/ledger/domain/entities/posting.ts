import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';

import { Direction, isDirection, oppositeOf } from '../value-objects/direction';
import {
    InvalidAccountReferenceError,
    InvalidDirectionError,
    NonPositiveAmountError,
} from '../errors';

export interface PostingProps {
    accountId: string,
    direction: Direction,
    amount: Money
}

export class Posting {
    private constructor(
        readonly accountId: string,
        readonly direction: Direction,
        readonly amount: Money
    ) {
        Object.freeze(this);
    }

    static create(props: PostingProps): Posting {
        if (props.accountId.trim().length === 0) {
            throw new InvalidAccountReferenceError(props.accountId);
        }
        if (!isDirection(props.direction)) {
            throw new InvalidDirectionError(props.direction);
        }
        if (!props.amount.isPositive()) {
            throw new NonPositiveAmountError(props.amount.toString());
        }

        return new Posting(props.accountId.trim(), props.direction, props.amount)
    }

    /**
     * Shortcuts for creating a debit or credit posting.
     */
    static debit(accountId: string, amount: Money): Posting {
        return Posting.create({
            accountId,
            direction: Direction.DEBIT,
            amount
        });
    }
    static credit(accountId: string, amount: Money): Posting {
        return Posting.create({
            accountId,
            direction: Direction.CREDIT,
            amount
        });
    }

    get isDebit(): boolean {
        return this.direction === Direction.DEBIT;
    }
    get isCredit(): boolean {
        return this.direction === Direction.CREDIT;
    }
    get currency(): Currency {
        return this.amount.currency;
    }

    reversed(): Posting {
        return Posting.create({
            accountId: this.accountId,
            direction: oppositeOf(this.direction),
            amount: this.amount
        });
    }

    toString(): string {
        return `${this.direction} ${this.accountId} ${this.amount.toString()}`;
    }
    toJSON() {
        return {
            accountId: this.accountId,
            direction: this.direction,
            amount: this.amount.toJSON()
        }
    }
}