import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';
import { Money } from '@/shared/kernel/money';
import { Clock } from '@/shared/kernel/ports/clock';
import { IdGenerator } from '@/shared/kernel/ports/id-generator';

import { EntryType, JournalEntry } from '../../domain/entities/journal-entry';
import { Posting } from '../../domain/entities/posting';
import { SameAccountTransferError } from '../../domain/errors';
import { UnitOfWork } from '../../domain/ports/unit-of-work';
import { planEntry } from '../../domain/services/posting.service';
import { entryPosted } from '../events';
import { IdempotentOutcome, runOnce } from '../idempotency';
import { MoneyInput } from './post-transfer';

export const clearingAccountFor = (currency: Currency): string =>
  `system:fx_clearing:${currency.code}`;

export interface PostFxTransferCommand {
  idempotencyKey: string;
  actorId: string;
  fromAccountId: string;
  toAccountId: string;
  fromAmount: MoneyInput;
  rate: string;
  toCurrency: string;
  reference?: string;
}

export interface PostFxTransferResult {
  entryId: string;
  postedAt: string;
  sent: MoneyInput;
  received: MoneyInput;
  rate: string;
  balances: Record<string, string>;
}

export class PostFxTransferHandler {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(
    command: PostFxTransferCommand,
  ): Promise<IdempotentOutcome<PostFxTransferResult>> {
    if (command.fromAccountId === command.toAccountId) {
      throw new SameAccountTransferError(command.fromAccountId);
    }

    const fromCurrency = Currency.fromCode(command.fromAmount.currency);
    const toCurrency = Currency.fromCode(command.toCurrency);

    const sent = Money.fromDecimalString(
      command.fromAmount.amount,
      fromCurrency,
    );
    const rate = ExchangeRate.of(command.rate, fromCurrency, toCurrency);
    const received = sent.convertTo(rate);

    const fromClearing = clearingAccountFor(fromCurrency);
    const toClearing = clearingAccountFor(toCurrency);

    return this.unitOfWork.withTransaction((context) =>
      runOnce(context, command.idempotencyKey, command, async () => {
        const entry = JournalEntry.create({
          id: this.ids.next(),
          postings: [
            Posting.debit(command.fromAccountId, sent),
            Posting.credit(fromClearing, sent),
            Posting.debit(toClearing, received),
            Posting.credit(command.toAccountId, received),
          ],
          occurredAt: this.clock.now(),
          metadata: {
            type: EntryType.FX_TRANSFER,
            actorId: command.actorId,
            reference: command.reference,
            idempotencyKey: command.idempotencyKey,
            exchangeRate: rate,
          },
        });

        const accountIds = entry.involvedAccountIds();
        const balances = await context.balances.lockAndRead(accountIds);
        const accounts = await context.accounts.findByIds(accountIds);

        const plan = planEntry(entry, accounts, balances);

        await context.journal.append(entry);
        await context.outbox.enqueue(entryPosted(entry, this.ids.next()));
        await context.balances.applyDeltas(plan.deltas);

        return {
          entryId: entry.id,
          postedAt: entry.occurredAt.toISOString(),
          sent: command.fromAmount,
          received: {
            amount: received.toDecimalString(),
            currency: toCurrency.code,
          },
          rate: rate.toDecimalString(),
          balances: Object.fromEntries(
            [...plan.resultingBalances].map(([id, balance]) => [
              id,
              balance.toDecimalString(),
            ]),
          ),
        };
      }),
    );
  }
}
