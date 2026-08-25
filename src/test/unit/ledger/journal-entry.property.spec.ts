import fc from 'fast-check';

import {
  EntryType,
  JournalEntry,
} from '@/modules/ledger/domain/entities/journal-entry';
import { Posting } from '@/modules/ledger/domain/entities/posting';
import { Direction } from '@/modules/ledger/domain/value-objects/direction';
import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';

const USD = Currency.fromCode('USD');
const MXN = Currency.fromCode('MXN');
const JPY = Currency.fromCode('JPY');

const MIN_MINOR_UNITS = 1n;
const MAX_MINOR_UNITS = 10n ** 12n;
const MAX_POSTINGS = 10;

/**
 * One movement of value: an amount that enters the entry on the debit side and
 * leaves it on the credit side, always in a single currency. Balance per
 * currency is therefore a property of how a leg is built, not something the
 * generator has to search for.
 *
 * `splitCredit` lets the credit side land on two accounts instead of one, which
 * is what makes odd-sized entries (3, 5, 7, 9 postings) reachable while keeping
 * every individual amount inside [1, 10^12].
 */
interface Leg {
  currency: Currency;
  amount: bigint;
  debitAccountId: string;
  creditAccountIds: [string, string];
  splitCredit: boolean;
  splitCut: bigint;
}

const currencyArb = fc.constantFrom(USD, MXN, JPY);
const amountArb = fc.bigInt({ min: MIN_MINOR_UNITS, max: MAX_MINOR_UNITS });
const accountIdArb = fc.constantFrom(
  'customer:sergio',
  'customer:ana',
  'system:fx_clearing',
  'system:fees',
  'system:cash',
);

const legArb: fc.Arbitrary<Leg> = fc.record({
  currency: currencyArb,
  amount: amountArb,
  debitAccountId: accountIdArb,
  creditAccountIds: fc.tuple(accountIdArb, accountIdArb),
  splitCredit: fc.boolean(),
  splitCut: amountArb,
});

/**
 * Turns legs into postings, splitting a credit side only while there is still
 * room for the two postings every remaining leg needs. That budget is what
 * keeps the resulting array between 2 and 10 postings.
 */
function postingsFrom(legs: Leg[]): Posting[] {
  const postings: Posting[] = [];

  legs.forEach((leg, index) => {
    const money = (minorUnits: bigint) =>
      Money.fromMinorUnits(minorUnits, leg.currency);
    const reservedForRemainingLegs = (legs.length - index - 1) * 2;

    postings.push(Posting.debit(leg.debitAccountId, money(leg.amount)));

    const canSplit =
      leg.splitCredit &&
      leg.amount > 1n &&
      postings.length + 2 + reservedForRemainingLegs <= MAX_POSTINGS;

    if (!canSplit) {
      postings.push(Posting.credit(leg.creditAccountIds[0], money(leg.amount)));
      return;
    }

    // `splitCut` is folded into [1, amount - 1] so both halves stay strictly
    // positive, which is what Posting.create demands.
    const firstHalf = (leg.splitCut % (leg.amount - 1n)) + 1n;
    postings.push(Posting.credit(leg.creditAccountIds[0], money(firstHalf)));
    postings.push(
      Posting.credit(leg.creditAccountIds[1], money(leg.amount - firstHalf)),
    );
  });

  return postings;
}

const balancedPostingsArb: fc.Arbitrary<Posting[]> = fc
  .array(legArb, { minLength: 1, maxLength: MAX_POSTINGS / 2 })
  .map(postingsFrom);

function entryFrom(postings: Posting[]): JournalEntry {
  return JournalEntry.create({
    id: 'entry-property',
    postings,
    occurredAt: new Date(),
    metadata: {
      type: EntryType.ADJUSTMENT,
      actorId: 'user-1',
    },
  });
}

describe('JournalEntry (property based)', () => {
  describe('The generator only produces balanced sets of postings', () => {
    it('Yields between 2 and 10 postings, in USD, MXN or JPY, within [1, 10^12]', () => {
      fc.assert(
        fc.property(balancedPostingsArb, (postings) => {
          expect(postings.length).toBeGreaterThanOrEqual(2);
          expect(postings.length).toBeLessThanOrEqual(MAX_POSTINGS);

          for (const posting of postings) {
            expect(['USD', 'MXN', 'JPY']).toContain(posting.currency.code);
            expect(
              posting.amount.minorUnits >= MIN_MINOR_UNITS &&
                posting.amount.minorUnits <= MAX_MINOR_UNITS,
            ).toBe(true);
          }
        }),
      );
    });

    it('Yields debits equal to credits in every currency independently', () => {
      fc.assert(
        fc.property(balancedPostingsArb, (postings) => {
          for (const currency of [USD, MXN, JPY]) {
            const debits = postings
              .filter(
                (posting) =>
                  posting.currency.equals(currency) &&
                  posting.direction === Direction.DEBIT,
              )
              .reduce(
                (total, posting) => total + posting.amount.minorUnits,
                0n,
              );
            const credits = postings
              .filter(
                (posting) =>
                  posting.currency.equals(currency) &&
                  posting.direction === Direction.CREDIT,
              )
              .reduce(
                (total, posting) => total + posting.amount.minorUnits,
                0n,
              );

            expect(debits).toBe(credits);
          }
        }),
      );
    });
  });

  describe('The double entry invariant holds for any balanced set of postings', () => {
    it('create() never throws', () => {
      fc.assert(
        fc.property(balancedPostingsArb, (postings) => {
          expect(() => entryFrom(postings)).not.toThrow();
        }),
      );
    });

    it('reverse() never throws on the resulting entry', () => {
      fc.assert(
        fc.property(balancedPostingsArb, (postings) => {
          const entry = entryFrom(postings);
          expect(() =>
            entry.reverse(
              'entry-property-reversal',
              new Date(),
              'user-2',
              'Reversal of entry-property',
            ),
          ).not.toThrow();
        }),
      );
    });

    it('The reversal stays balanced in every currency of the original entry', () => {
      fc.assert(
        fc.property(balancedPostingsArb, (postings) => {
          const entry = entryFrom(postings);
          const reversal = entry.reverse(
            'entry-property-reversal',
            new Date(),
            'user-2',
            'Reversal of entry-property',
          );

          for (const currency of entry.currencies) {
            expect(reversal.totalDebitsIn(currency).minorUnits).toBe(
              entry.totalCreditsIn(currency).minorUnits,
            );
            expect(reversal.totalCreditsIn(currency).minorUnits).toBe(
              entry.totalDebitsIn(currency).minorUnits,
            );
          }
        }),
      );
    });
  });
});
