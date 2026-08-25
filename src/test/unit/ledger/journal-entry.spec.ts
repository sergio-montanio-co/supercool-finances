import { EntryType, JournalEntry } from "@/modules/ledger/domain/entities/journal-entry";
import { Posting } from "@/modules/ledger/domain/entities/posting";
import { Direction } from "@/modules/ledger/domain/value-objects/direction";
import { UnbalancedEntryError, EntryTooSmallError } from "@/modules/ledger/domain/errors";
import { Money } from "@/shared/kernel/money";
import { Currency } from "@/shared/kernel/currency";

const USD = Currency.fromCode('USD');
const EUR = Currency.fromCode('EUR');
const MXN = Currency.fromCode('MXN');

describe('JournalEntry', () => {
    describe('Invariant in a single currency', () => {
        it('Accepts a balanced entry from 2 postings', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            expect(() => JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt: new Date(),
                metadata: {
                    type: 'DEPOSIT',
                    actorId: 'user-1',
                },
            })).not.toThrow();
        });
        it('Rejects an unbalanced entry from 2 postings', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('90.00', USD),
            });
            expect(() => JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt: new Date(),
                metadata: {
                    type: 'DEPOSIT',
                    actorId: 'user-1',
                },
            })).toThrow(UnbalancedEntryError);
        });
        it('Rejects a single posting entry', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            expect(() => JournalEntry.create({
                id: 'entry-1',
                postings: [debit],
                occurredAt: new Date(),
                metadata: {
                    type: 'DEPOSIT',
                    actorId: 'user-1',
                },
            })).toThrow(EntryTooSmallError);
        });
        it('The error reports currency and exact imbalance', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('90.00', USD),
            });
            const action = () =>
                JournalEntry.create({
                    id: 'entry-1',
                    postings: [debit, credit],
                    occurredAt: new Date(),
                    metadata: {
                        type: EntryType.DEPOSIT,
                        actorId: 'user-1',
                    },
                });
            expect(action).toThrow(UnbalancedEntryError);

            try {
                action();
            } catch (error) {
                expect(error).toHaveProperty(
                    'message',
                    `Journal entry does not balance per currency — ${debit.amount.currency}: debits ${debit.amount.toDecimalString()} vs credits ${credit.amount.toDecimalString()}`
                );
            }
        });
    });

    describe('Invariant in multiple currencies', () => {
        it('Accepts a FX entry with 4 postings that balances in each currency', () => {
            const debitUSD = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const creditUSD = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const debitEUR = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('90.00', EUR),
            });
            const creditEUR = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('90.00', EUR),
            });
            expect(() => JournalEntry.create({
                id: 'entry-1',
                postings: [debitUSD, creditUSD, debitEUR, creditEUR],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            })).not.toThrow();
        });
        it('Rejects if USD postings are balanced but MXN postings are not', () => {
            const debitUSD = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const creditUSD = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const debitMXN = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('90.00', MXN),
            });
            const creditMXN = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('80.00', MXN),
            });
            expect(() => JournalEntry.create({
                id: 'entry-1',
                postings: [debitUSD, creditUSD, debitMXN, creditMXN],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            })).toThrow(UnbalancedEntryError);
        });
        it('Does not accept a posting that is balanced without distinction of currency', () => {
            const debitUSD = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const creditMXN = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', MXN),
            });
            expect(() => JournalEntry.create({
                id: 'entry-1',
                postings: [debitUSD, creditMXN],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            })).toThrow(UnbalancedEntryError);
        });
        it('isMultiCurrency returns true if there are postings in more than one currency', () => {
            const debitUSD = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const creditUSD = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const debitEUR = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('90.00', EUR),
            });
            const creditEUR = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('90.00', EUR),
            });
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debitUSD, creditUSD, debitEUR, creditEUR],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            expect(entry.isMultiCurrency).toBe(true);
        });
    });

    describe('Inmutability', () => {
        it('Postings[] is frozen and cannot be modified', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            expect(Object.isFrozen(entry.postings)).toBe(true);
            expect(() => {
                (entry.postings as Posting[]).push(
                    Posting.create({
                        accountId: 'another-account',
                        direction: Direction.DEBIT,
                        amount: Money.fromDecimalString('50.00', USD),
                    }),
                );
            }).toThrow();
        });
        it('Update the occurredAt date does not modify the original date', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const occurredAt = new Date();
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt,
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            occurredAt.setFullYear(2000);
            expect(entry.occurredAt.getFullYear()).not.toBe(2000);
        });
    });

    describe('Deterministic blockchain-like behavior', () => {
        it('involvedAccounts() returns the list of accounts sorted and not repeated', () => {
            const debit1 = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const debit2 = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('50.00', USD),
            });
            const credit1 = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('150.00', USD),
            });
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debit1, debit2, credit1],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            expect(entry.involvedAccounts()).toEqual(['cash-account', 'revenue-account']);
        });
    });

    describe('Reversal', () => {
        it('Flips the direction of all postings', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            const reversedEntry = entry.reverse(
                'entry-2',
                new Date(),
                'user-2',
                'Reversal of entry-1'
            );
            expect(reversedEntry.postings[0].direction).toBe(Direction.CREDIT);
            expect(reversedEntry.postings[1].direction).toBe(Direction.DEBIT);
        });
        it('Reverse is balanced without extra validation', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            const reversedEntry = entry.reverse(
                'entry-2',
                new Date(),
                'user-2',
                'Reversal of entry-1',
            );
            expect(reversedEntry.totalDebitsIn(USD).toDecimalString()).toBe('100.00');
            expect(reversedEntry.totalCreditsIn(USD).toDecimalString()).toBe('100.00');
        });
        it('Registers reversalOf with the original entry id', () => {
            const debit = Posting.create({
                accountId: 'cash-account',
                direction: Direction.DEBIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const credit = Posting.create({
                accountId: 'revenue-account',
                direction: Direction.CREDIT,
                amount: Money.fromDecimalString('100.00', USD),
            });
            const entry = JournalEntry.create({
                id: 'entry-1',
                postings: [debit, credit],
                occurredAt: new Date(),
                metadata: {
                    type: EntryType.DEPOSIT,
                    actorId: 'user-1',
                },
            });
            const reversedEntry = entry.reverse(
                'entry-2',
                new Date(),
                'user-2',
                'Reversal of entry-1',
            );
            expect(reversedEntry.metadata.reversalOf).toBe('entry-1');
        });
    });
});