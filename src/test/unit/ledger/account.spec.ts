import { Account, AccountStatus, AccountType } from "@/modules/ledger/domain/value-objects/account-type";
import { AccountClosedError, AccountFrozenError, CurrencyNotAcceptedError } from "@/modules/ledger/domain/errors";
import { Direction } from "@/modules/ledger/domain/value-objects/direction";
import { Currency } from "@/shared/kernel/currency";
import { Money } from "@/shared/kernel/money";

const USD = Currency.fromCode('USD');

describe('Account', () => {
    describe('Normal side according the account type', () => {
        it('A liability account increases with credit', () => {
            const account = Account.open({
                id: 'liability-account',
                ownerId: null,
                type: AccountType.LIABILITY,
                currency: USD,
            });

            expect(account.normalBalance).toBe('CREDIT');
        });
        it('A asset account increases with debit', () => {
            const account = Account.open({
                id: 'asset-account',
                ownerId: null,
                type: AccountType.ASSET,
                currency: USD,
            });

            expect(account.normalBalance).toBe('DEBIT');
        });
        it('signedDelta returns negative un the opposite direction of a currency movement', () => {
            const account = Account.open({
                id: 'asset-account',
                ownerId: null,
                type: AccountType.ASSET,
                currency: USD,
            });

            const amount = Money.fromDecimalString('100.00', USD);
            const result = account.signedDelta(Direction.CREDIT, amount);
            expect(result.toDecimalString()).toBe('-100.00');
        });
        it('Rejects an amount with a different currency than the account', () => {
            const account = Account.open({
                id: 'asset-account',
                ownerId: null,
                type: AccountType.ASSET,
                currency: USD,
            });

            const EUR = Currency.fromCode('EUR');
            const amount = Money.fromDecimalString('100.00', EUR);

            expect(() => account.assertAccepts(amount)).toThrow(CurrencyNotAcceptedError);
        });
    });

    describe('State', () => {
        it('assertCanPost throws AccountFrozenError if is Frozen', () => {
            const account = Account.open(
                {
                    id: 'asset-account',
                    ownerId: null,
                    type: AccountType.ASSET,
                    currency: USD
                }
            )
            const frozenAccount = account.freeze();
            expect(() => frozenAccount.assertCanPost()).toThrow(AccountFrozenError)
        })
        it('assertCanPost throws AccountClosedError if is Closed', () => {
            const account = Account.open(
                {
                    id: 'asset-account',
                    ownerId: null,
                    type: AccountType.ASSET,
                    currency: USD
                }
            )
            const closedAccount = account.close();
            expect(() => closedAccount.assertCanPost()).toThrow(AccountClosedError)
        });
        it('Client account does not allow negative balance by default', () => {
            const account = Account.open(
                {
                    id: 'asset-account',
                    ownerId: 'user-1',
                    type: AccountType.ASSET,
                    currency: USD
                }
            )
            const negativeBalance = Money.fromDecimalString('-100.00', USD);
            expect(account.permitsBalance(negativeBalance)).toBe(false);
        });
        it('System account allows negative balance by default', () => {
            const account = Account.open(
                {
                    id: 'asset-account',
                    ownerId: null,
                    type: AccountType.ASSET,
                    currency: USD,
                    allowsNegativeBalance: true
                }
            )
            const negativeBalance = Money.fromDecimalString('-100.00', USD);
            expect(account.permitsBalance(negativeBalance)).toBe(true);
        }); 
    });

    describe('Open vs Rehydrate', () => {
        it('Open creates a new account with ACTIVE status', () => {
            const account = Account.open(
                {
                    id: 'asset-account',
                    ownerId: null,
                    type: AccountType.ASSET,
                    currency: USD
                }
            )
            expect(account.isActive).toBe(true);
        });
        it('Rehydrate creates a new account with the given status', () => {
            const account = Account.rehydrate(
                {
                    id: 'asset-account',
                    ownerId: null,
                    type: AccountType.ASSET,
                    currency: USD,
                    status: AccountStatus.CLOSED
                }
            )
            expect(account.status).toBe(AccountStatus.CLOSED);
        });
    });

    describe('Transactions', () => {
        it('freeze returns new account does not mutate the original', () => {
            const account = Account.open(
                {
                    id: 'asset-account',
                    ownerId: null,
                    type: AccountType.ASSET,
                    currency: USD
                }
            )
            const frozenAccount = account.freeze();
            expect(account.isActive).toBe(true);
            expect(frozenAccount.isActive).toBe(false);
        });
    });
});