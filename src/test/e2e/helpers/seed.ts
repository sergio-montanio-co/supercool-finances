import { INestApplication } from '@nestjs/common';

import {
  Account,
  AccountType,
} from '@/modules/ledger/domain/entities/account';
import type { UnitOfWork } from '@/modules/ledger/domain/ports/unit-of-work';
import { UNIT_OF_WORK } from '@/modules/ledger/ledger.tokens';
import { Currency } from '@/shared/kernel/currency';

export const USD = Currency.fromCode('USD');
export const MXN = Currency.fromCode('MXN');

export const SERGIO = 'user-sergio';
export const MARIA = 'user-maria';

export const SETTLEMENT_USD = 'system:settlement:USD';
export const CLEARING_USD = 'system:fx_clearing:USD';
export const CLEARING_MXN = 'system:fx_clearing:MXN';
export const SERGIO_USD = 'customer:sergio:USD';
export const SERGIO_MXN = 'customer:sergio:MXN';
export const MARIA_USD = 'customer:maria:USD';

const system = (id: string, currency: Currency, type: AccountType): Account =>
  Account.open({
    id,
    ownerId: null,
    type,
    currency,
    allowsNegativeBalance: true,
  });

const customer = (id: string, ownerId: string, currency: Currency): Account =>
  Account.open({
    id,
    ownerId,
    type: AccountType.LIABILITY,
    currency,
    allowsNegativeBalance: false,
  });

// Two owners on purpose: without a second customer there is nothing to prove
// about authorization.
export async function seedLedger(app: INestApplication): Promise<void> {
  const unitOfWork = app.get<UnitOfWork>(UNIT_OF_WORK);

  await unitOfWork.withTransaction(async (ledger) => {
    const accounts = [
      system(SETTLEMENT_USD, USD, AccountType.ASSET),
      system(CLEARING_USD, USD, AccountType.LIABILITY),
      system(CLEARING_MXN, MXN, AccountType.LIABILITY),
      customer(SERGIO_USD, SERGIO, USD),
      customer(SERGIO_MXN, SERGIO, MXN),
      customer(MARIA_USD, MARIA, USD),
    ];

    for (const account of accounts) await ledger.accounts.insert(account);
  });
}
