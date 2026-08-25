import { Currency } from '@/shared/kernel/currency';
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

export interface MoneyInput {
  amount: string;
  currency: string;
}

export interface PostTransferCommand {
  idempotencyKey: string;
  actorId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: MoneyInput;
  reference?: string;
}

export interface PostTransferResult {
  entryId: string;
  postedAt: string;
  amount: MoneyInput;
  balances: Record<string, string>;
}

export class PostTransferHandler {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(
    command: PostTransferCommand,
  ): Promise<IdempotentOutcome<PostTransferResult>> {
    if (command.fromAccountId === command.toAccountId) {
      throw new SameAccountTransferError(command.fromAccountId);
    }

    const amount = Money.fromDecimalString(
      command.amount.amount,
      Currency.fromCode(command.amount.currency),
    );

    return this.unitOfWork.withTransaction((context) =>
      runOnce(context, command.idempotencyKey, command, async () => {
        const entry = JournalEntry.create({
          id: this.ids.next(),
          postings: [
            Posting.debit(command.fromAccountId, amount),
            Posting.credit(command.toAccountId, amount),
          ],
          occurredAt: this.clock.now(),
          metadata: {
            type: EntryType.TRANSFER,
            actorId: command.actorId,
            reference: command.reference,
            idempotencyKey: command.idempotencyKey,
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
          amount: command.amount,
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
