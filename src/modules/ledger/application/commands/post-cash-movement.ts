import { Currency } from '@/shared/kernel/currency';
import { Money } from '@/shared/kernel/money';
import { Clock } from '@/shared/kernel/ports/clock';
import { IdGenerator } from '@/shared/kernel/ports/id-generator';

import { EntryType, JournalEntry } from '../../domain/entities/journal-entry';
import { Posting } from '../../domain/entities/posting';
import { UnitOfWork } from '../../domain/ports/unit-of-work';
import { planEntry } from '../../domain/services/posting.service';
import { entryPosted } from '../events';
import { IdempotentOutcome, runOnce } from '../idempotency';
import { MoneyInput } from './post-transfer';

/** Where money entering or leaving the system is held on the bank's side. */
const settlementAccountFor = (currency: Currency): string =>
  `system:settlement:${currency.code}`;

export interface CashMovementCommand {
  idempotencyKey: string;
  actorId: string;
  accountId: string;
  amount: MoneyInput;
  reference?: string;
}

export interface CashMovementResult {
  entryId: string;
  postedAt: string;
  amount: MoneyInput;
  balance: string;
}

/**
 * Deposits and withdrawals are the same movement in opposite directions, so
 * they share one handler rather than two files that drift apart.
 */
export class PostCashMovementHandler {
  constructor(
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
  ) {}

  deposit(
    command: CashMovementCommand,
  ): Promise<IdempotentOutcome<CashMovementResult>> {
    return this.post(command, EntryType.DEPOSIT);
  }

  withdraw(
    command: CashMovementCommand,
  ): Promise<IdempotentOutcome<CashMovementResult>> {
    return this.post(command, EntryType.WITHDRAWAL);
  }

  private post(
    command: CashMovementCommand,
    type: typeof EntryType.DEPOSIT | typeof EntryType.WITHDRAWAL,
  ): Promise<IdempotentOutcome<CashMovementResult>> {
    const currency = Currency.fromCode(command.amount.currency);
    const amount = Money.fromDecimalString(command.amount.amount, currency);
    const settlement = settlementAccountFor(currency);

    const isDeposit = type === EntryType.DEPOSIT;
    const debitAccount = isDeposit ? settlement : command.accountId;
    const creditAccount = isDeposit ? command.accountId : settlement;

    return this.unitOfWork.withTransaction((context) =>
      runOnce(context, command.idempotencyKey, command, async () => {
        const entry = JournalEntry.create({
          id: this.ids.next(),
          postings: [
            Posting.debit(debitAccount, amount),
            Posting.credit(creditAccount, amount),
          ],
          occurredAt: this.clock.now(),
          metadata: {
            type,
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
          balance: plan.resultingBalances
            .get(command.accountId)!
            .toDecimalString(),
        };
      }),
    );
  }
}
