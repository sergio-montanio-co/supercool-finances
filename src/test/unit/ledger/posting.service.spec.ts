import { Account, AccountType } from '@/modules/ledger/domain/entities/account';
import {
  AccountFrozenError,
  CurrencyNotAcceptedError,
  InsufficientFundsError,
  UnknownAccountError,
} from '@/modules/ledger/domain/errors';
import { planEntry } from '@/modules/ledger/domain/services/posting.service';
import { Money } from '@/shared/kernel/money';

import {
  MXN,
  USD,
  account,
  balancedTransfer,
  createUsdToMxnFxEntry,
  mxn,
  usd,
} from '../../fixtures/entries';

const CUSTOMER = 'customer:sergio:USD';
const MERCHANT = 'customer:merchant:USD';

const customerAccount = (allowsNegative = false): Account =>
  account(CUSTOMER, USD, AccountType.LIABILITY, allowsNegative);
const merchantAccount = (): Account =>
  account(MERCHANT, USD, AccountType.LIABILITY, false);

const balances = (entries: Record<string, Money>): Map<string, Money> =>
  new Map(Object.entries(entries));

const accountsOf = (...list: Account[]): Map<string, Account> =>
  new Map(list.map((item) => [item.id, item]));

/**
 * planEntry is where every "may this money move" rule lives, and it is pure:
 * no database, no transaction, two Maps in and a decision out. That is the
 * whole reason these cases can be exhaustive and still run in milliseconds.
 */
describe('planEntry', () => {
  describe('translating postings into balance movements', () => {
    it('debits the sender and credits the receiver of a liability transfer', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('30.00'),
      });

      const plan = planEntry(
        entry,
        accountsOf(customerAccount(), merchantAccount()),
        balances({ [CUSTOMER]: usd('100.00'), [MERCHANT]: usd('0.00') }),
      );

      // Customer accounts are liabilities: a debit reduces what the bank owes.
      expect(plan.deltas.get(CUSTOMER)!.toDecimalString()).toBe('-30.00');
      expect(plan.deltas.get(MERCHANT)!.toDecimalString()).toBe('30.00');
      expect(plan.resultingBalances.get(CUSTOMER)!.toDecimalString()).toBe(
        '70.00',
      );
      expect(plan.resultingBalances.get(MERCHANT)!.toDecimalString()).toBe(
        '30.00',
      );
    });

    it('produces one net delta per account across both currency blocks of an FX entry', () => {
      const entry = createUsdToMxnFxEntry();

      const plan = planEntry(
        entry,
        accountsOf(
          account('customer:sergio:USD', USD, AccountType.LIABILITY, false),
          account('customer:sergio:MXN', MXN, AccountType.LIABILITY, false),
          // Clearing accounts are LIABILITIES, not assets: they record what
          // the FX desk is holding on each side, not cash the bank owns.
          // The cash itself never moved — it is still in settlement.
          account('system:fx_clearing:USD', USD, AccountType.LIABILITY, true),
          account('system:fx_clearing:MXN', MXN, AccountType.LIABILITY, true),
        ),
        balances({
          'customer:sergio:USD': usd('500.00'),
          'customer:sergio:MXN': mxn('0.00'),
          'system:fx_clearing:USD': usd('0.00'),
          'system:fx_clearing:MXN': mxn('0.00'),
        }),
      );

      expect(plan.deltas.get('customer:sergio:USD')!.toDecimalString()).toBe(
        '-100.00',
      );
      expect(plan.deltas.get('customer:sergio:MXN')!.toDecimalString()).toBe(
        '1700.00',
      );

      // The desk is now holding 100 USD and is short 1,700 MXN. Those two do
      // not cancel — they are different units — and that open position IS the
      // bank's FX exposure. Revaluing it against the market is where an FX
      // gain or loss comes from.
      expect(plan.deltas.get('system:fx_clearing:USD')!.toDecimalString()).toBe(
        '100.00',
      );
      expect(plan.deltas.get('system:fx_clearing:MXN')!.toDecimalString()).toBe(
        '-1700.00',
      );
    });

    it('accumulates several postings on the same account into a single delta', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('10.00'),
      });

      const plan = planEntry(
        entry,
        accountsOf(customerAccount(), merchantAccount()),
        balances({ [CUSTOMER]: usd('10.00'), [MERCHANT]: usd('0.00') }),
      );

      expect(plan.deltas.size).toBe(2);
    });
  });

  describe('refusing movements the ledger must not make', () => {
    it('rejects a transfer that would overdraw a customer account', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('100.01'),
      });

      expect(() =>
        planEntry(
          entry,
          accountsOf(customerAccount(), merchantAccount()),
          balances({ [CUSTOMER]: usd('100.00'), [MERCHANT]: usd('0.00') }),
        ),
      ).toThrow(InsufficientFundsError);
    });

    it('allows the same overdraft on an account that is permitted to go negative', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('100.01'),
      });

      const plan = planEntry(
        entry,
        accountsOf(customerAccount(true), merchantAccount()),
        balances({ [CUSTOMER]: usd('100.00'), [MERCHANT]: usd('0.00') }),
      );

      expect(plan.resultingBalances.get(CUSTOMER)!.toDecimalString()).toBe(
        '-0.01',
      );
    });

    it('rejects any movement on a frozen account, whatever the amount', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('0.01'),
      });

      expect(() =>
        planEntry(
          entry,
          accountsOf(customerAccount().freeze(), merchantAccount()),
          balances({ [CUSTOMER]: usd('100.00'), [MERCHANT]: usd('0.00') }),
        ),
      ).toThrow(AccountFrozenError);
    });

    it('rejects a posting whose currency is not the account currency', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('10.00'),
      });

      expect(() =>
        planEntry(
          entry,
          accountsOf(
            account(CUSTOMER, MXN, AccountType.LIABILITY, false),
            merchantAccount(),
          ),
          balances({ [CUSTOMER]: mxn('100.00'), [MERCHANT]: usd('0.00') }),
        ),
      ).toThrow(CurrencyNotAcceptedError);
    });

    it('refuses to plan when an involved account was not loaded', () => {
      const entry = balancedTransfer({
        debitAccountId: CUSTOMER,
        creditAccountId: MERCHANT,
        amount: usd('10.00'),
      });

      expect(() =>
        planEntry(
          entry,
          accountsOf(customerAccount()),
          balances({ [CUSTOMER]: usd('100.00') }),
        ),
      ).toThrow(UnknownAccountError);
    });
  });
});
