import { Money } from '@/shared/kernel/money';
import { Currency } from '@/shared/kernel/currency';
import { Posting } from '@/modules/ledger/domain/entities/posting';
import { Direction } from '@/modules/ledger/domain/value-objects/direction';
import {
    EntryType,
    JournalEntry,
} from '@/modules/ledger/domain/entities/journal-entry';

const USD = Currency.fromCode('USD');
const MXN = Currency.fromCode('MXN');

export function createUsdToMxnFxEntry(): JournalEntry {
    const debitUsd = Posting.create({
        accountId: 'customer:sergio:USD',
        direction: Direction.DEBIT,
        amount: Money.fromDecimalString('100.00', USD),
    });

    const creditUsd = Posting.create({
        accountId: 'system:fx_clearing:USD',
        direction: Direction.CREDIT,
        amount: Money.fromDecimalString('100.00', USD),
    });

    const debitMxn = Posting.create({
        accountId: 'system:fx_clearing:MXN',
        direction: Direction.DEBIT,
        amount: Money.fromDecimalString('1700.00', MXN),
    });

    const creditMxn = Posting.create({
        accountId: 'customer:sergio:MXN',
        direction: Direction.CREDIT,
        amount: Money.fromDecimalString('1700.00', MXN),
    });

    return JournalEntry.create({
        id: 'entry-usd-mxn-100',
        postings: [
            debitUsd,
            creditUsd,
            debitMxn,
            creditMxn,
        ],
        occurredAt: new Date(),
        metadata: {
            type: EntryType.FX_TRANSFER,
            actorId: 'sergio',
        },
    });
}