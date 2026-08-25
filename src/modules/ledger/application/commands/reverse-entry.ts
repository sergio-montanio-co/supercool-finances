import { Clock } from '@/shared/kernel/ports/clock';
import { IdGenerator } from '@/shared/kernel/ports/id-generator';

import {
  EntryAlreadyReversedError,
  EntryNotFoundError,
} from '../../domain/errors';
import { UnitOfWork } from '../../domain/ports/unit-of-work';
import { planEntry } from '../../domain/services/posting.service';
import { entryPosted } from '../events';
import { IdempotentOutcome, runOnce } from '../idempotency';

export interface ReverseEntryCommand {
  idempotencyKey: string;
  actorId: string;
  entryId: string;
  reason: string;
}

export interface ReverseEntryResult {
  entryId: string;
  reversalOf: string;
  postedAt: string;
  balances: Record<string, string>;
}

export class ReverseEntryHandler {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  async execute(
    command: ReverseEntryCommand,
  ): Promise<IdempotentOutcome<ReverseEntryResult>> {
    return this.unitOfWork.withTransaction((context) =>
      runOnce(context, command.idempotencyKey, command, async () => {
        const original = await context.journal.findById(command.entryId);
        if (!original) throw new EntryNotFoundError(command.entryId);

        // Checked here, before any balance is touched. Letting the unique
        // index catch it would mean whichever failure fires first wins, and
        // the first one to fire is usually the wrong story: reversing an entry
        // whose counterparty has since spent the money fails on *their*
        // balance, which tells the caller nothing about what they did wrong.
        if (await context.journal.hasReversal(original.id)) {
          throw new EntryAlreadyReversedError(original.id);
        }

        const reversal = original.reverse(
          this.ids.next(),
          this.clock.now(),
          command.actorId,
          command.reason,
        );

        const accountIds = reversal.involvedAccountIds();
        const balances = await context.balances.lockAndRead(accountIds);
        const accounts = await context.accounts.findByIds(accountIds);

        const plan = planEntry(reversal, accounts, balances);

        await context.journal.append(reversal);
        await context.outbox.enqueue(entryPosted(reversal, this.ids.next()));
        await context.balances.applyDeltas(plan.deltas);

        return {
          entryId: reversal.id,
          reversalOf: original.id,
          postedAt: reversal.occurredAt.toISOString(),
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
