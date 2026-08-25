import { Currency } from '@/shared/kernel/currency';
import {
  Account,
  toAccountStatus,
  toAccountType,
} from '@/modules/ledger/domain/entities/account';

/**
 * The shape of an `accounts` row. It lives here, not in the domain: snake_case
 * columns and driver string types describe the table, not the model.
 */
export interface AccountRow {
  id: string;
  owner_id: string | null;
  type: string;
  currency: string;
  status: string;
  allows_negative_balance: boolean;
}

export const AccountMapper = {
  /**
   * Values arriving from the database are parsed, not cast. A row written by
   * something that bypassed the domain must fail loudly here rather than
   * become an account in an impossible state.
   */
  toDomain(row: AccountRow): Account {
    return Account.rehydrate({
      id: row.id,
      ownerId: row.owner_id,
      type: toAccountType(row.type),
      currency: Currency.fromCode(row.currency),
      status: toAccountStatus(row.status),
      allowsNegativeBalance: row.allows_negative_balance,
    });
  },

  toRow(account: Account): AccountRow {
    return {
      id: account.id,
      owner_id: account.ownerId,
      type: account.type,
      currency: account.currency.code,
      status: account.status,
      allows_negative_balance: account.allowsNegativeBalance,
    };
  },
};
