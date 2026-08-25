import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';
import { Posting } from '@/modules/ledger/domain/entities/posting';
import { Direction } from '@/modules/ledger/domain/value-objects/direction';
import {
    NonPositiveAmountError,
    InvalidAccountReferenceError,
    InvalidDirectionError
} from '@/modules/ledger/domain/errors';

const USD = Currency.fromCode('USD');

describe('Posting', () => {
    describe('Positive amount validation', () => {
        it('Rejects zero amount', () => {
            const amount = Money.zero(USD);
            expect(() => Posting.create({
                accountId: 'A',
                direction: Direction.DEBIT,
                amount
            })).toThrow(NonPositiveAmountError);
        });
        it('Rejects negative amount', () => {
            const amount = Money.fromDecimalString('-100.00', USD);
            expect(() => Posting.create({
                accountId: 'A',
                direction: Direction.DEBIT,
                amount
            })).toThrow(NonPositiveAmountError);
        });
        it('Error message explains the sign of the amount is carried by the direction', () => {
            const amount = Money.fromDecimalString('-100.00', USD);
            expect(() => Posting.create({
                accountId: 'A',
                direction: Direction.DEBIT,
                amount
            })).toThrow(/The sign of a movement is carried by its direction, never by its amount/);
        });
    });

    describe('Account reference validation', () => {
        it('Rejects empty account reference', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            expect(() => Posting.create({
                accountId: '',
                direction: Direction.DEBIT,
                amount
            })).toThrow(InvalidAccountReferenceError);
        });
        it('Rejects whitespace-only account reference', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            expect(() => Posting.create({
                accountId: '   ',
                direction: Direction.DEBIT,
                amount
            })).toThrow(InvalidAccountReferenceError);
        });
        it('Trim whitespace from account reference', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            const posting = Posting.create({
                accountId: '   A   ',
                direction: Direction.DEBIT,
                amount
            });
            expect(posting.accountId).toBe('A');
        });
        it('Reject unknown direction from external input', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            expect(() => Posting.create({
                accountId: 'A',
                direction: 'UNKNOWN' as Direction,
                amount
            })).toThrow(InvalidDirectionError);
        });
        it('debit() produces a posting with direction DEBIT', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            const posting = Posting.debit('A', amount);
            expect(posting.isDebit).toBe(true);
        });
        it('credit() produces a posting with direction CREDIT', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            const posting = Posting.credit('A', amount);
            expect(posting.isCredit).toBe(true);
        });
        it('reversed() inverts the direction and keeps amount and accountId', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            const posting = Posting.debit('A', amount);
            const reversed = posting.reversed();
            expect(reversed.isCredit).toBe(true);
            expect(reversed.amount.equals(amount)).toBe(true);
            expect(reversed.accountId).toBe('A');
        });
        it('reversed() twice returns the original posting', () => {
            const amount = Money.fromDecimalString('100.00', USD);
            const posting = Posting.debit('A', amount);
            const reversedTwice = posting.reversed().reversed();
            expect(reversedTwice.isDebit).toBe(true);
            expect(reversedTwice.amount.equals(amount)).toBe(true);
            expect(reversedTwice.accountId).toBe('A');
        });
    });
});