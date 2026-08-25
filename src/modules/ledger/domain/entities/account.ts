import { Money } from '@/shared/kernel/money';
import {
  AccountClosedError,
  AccountFrozenError,
  CurrencyNotAcceptedError,
  InvalidAccountReferenceError,
  InvalidStoredValueError,
} from '../errors';
import { Direction } from '../value-objects/direction';
import { Currency } from '@/shared/kernel/currency';

export const AccountType = {
  ASSET: 'ASSET',
  LIABILITY: 'LIABILITY',
  EQUITY: 'EQUITY',
  REVENUE: 'REVENUE',
  EXPENSE: 'EXPENSE',
} as const;

export type AccountType = (typeof AccountType)[keyof typeof AccountType];

function normalBalanceOf(type: AccountType): Direction {
  switch (type) {
    case AccountType.ASSET:
    case AccountType.EXPENSE:
      return Direction.DEBIT;
    case AccountType.LIABILITY:
    case AccountType.EQUITY:
    case AccountType.REVENUE:
      return Direction.CREDIT;
    default: {
      const exhaustive: never = type;
      throw new Error(`Unhandled account type: ${String(exhaustive)}`);
    }
  }
}

export const AccountStatus = {
  ACTIVE: 'ACTIVE',
  FROZEN: 'FROZEN',
  CLOSED: 'CLOSED',
} as const;
export type AccountStatus = (typeof AccountStatus)[keyof typeof AccountStatus];

export function toAccountType(value: string): AccountType {
  if ((Object.values(AccountType) as string[]).includes(value)) {
    return value as AccountType;
  }
  throw new InvalidStoredValueError(
    'accounts.type',
    value,
    Object.values(AccountType),
  );
}

export function toAccountStatus(value: string): AccountStatus {
  if ((Object.values(AccountStatus) as string[]).includes(value)) {
    return value as AccountStatus;
  }
  throw new InvalidStoredValueError(
    'accounts.status',
    value,
    Object.values(AccountStatus),
  );
}

export interface OpenAccountProps {
  id: string;
  ownerId: string | null;
  type: AccountType;
  currency: Currency;
  allowsNegativeBalance?: boolean;
}

export interface RehydrateAccountProps extends OpenAccountProps {
  status: AccountStatus;
}

export class Account {
  private constructor(
    readonly id: string,
    readonly ownerId: string | null,
    readonly type: AccountType,
    readonly currency: Currency,
    readonly status: AccountStatus,
    readonly allowsNegativeBalance: boolean,
  ) {
    Object.freeze(this);
  }

  static open(props: OpenAccountProps): Account {
    if (!props.id?.trim()) {
      throw new InvalidAccountReferenceError(props.id);
    }

    return new Account(
      props.id.trim(),
      props.ownerId,
      props.type,
      props.currency,
      AccountStatus.ACTIVE,
      props.allowsNegativeBalance ?? false,
    );
  }

  static rehydrate(props: RehydrateAccountProps): Account {
    return new Account(
      props.id,
      props.ownerId,
      props.type,
      props.currency,
      props.status,
      props.allowsNegativeBalance ?? false,
    );
  }

  get normalBalance(): Direction {
    return normalBalanceOf(this.type);
  }
  /**
   * System accounts are null, does not belong to any user
   */
  get isSystemAccount(): boolean {
    return this.ownerId === null;
  }
  get isActive(): boolean {
    return this.status === AccountStatus.ACTIVE;
  }

  assertAccepts(amount: Money): void {
    if (!amount.currency.equals(this.currency)) {
      throw new CurrencyNotAcceptedError(
        this.id,
        this.currency.code,
        amount.currency.code,
      );
    }
  }
  signedDelta(direction: Direction, amount: Money): Money {
    this.assertAccepts(amount);
    return direction === this.normalBalance ? amount : amount.negated();
  }
  assertCanPost(): void {
    if (this.status === AccountStatus.CLOSED) {
      throw new AccountClosedError(this.id);
    }
    if (this.status === AccountStatus.FROZEN) {
      throw new AccountFrozenError(this.id);
    }
  }
  permitsBalance(resultingBalance: Money): boolean {
    this.assertAccepts(resultingBalance);
    return this.allowsNegativeBalance || !resultingBalance.isNegative();
  }

  freeze(): Account {
    return new Account(
      this.id,
      this.ownerId,
      this.type,
      this.currency,
      AccountStatus.FROZEN,
      this.allowsNegativeBalance,
    );
  }
  close(): Account {
    return new Account(
      this.id,
      this.ownerId,
      this.type,
      this.currency,
      AccountStatus.CLOSED,
      this.allowsNegativeBalance,
    );
  }
}
