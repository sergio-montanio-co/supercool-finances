import { UnitOfWork } from '../../domain/ports/unit-of-work';

export interface GetStatementQuery {
  accountId: string;
  limit?: number;
  before?: Date;
}

export interface StatementLine {
  entryId: string;
  type: string;
  occurredAt: string;
  direction: string;
  amount: string;
  currency: string;
  counterparties: string[];
  reference?: string;
}

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

export class GetStatementHandler {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  execute(query: GetStatementQuery): Promise<StatementLine[]> {
    const limit = Math.min(
      Math.max(1, query.limit ?? DEFAULT_LIMIT),
      MAX_LIMIT,
    );

    return this.unitOfWork.withTransaction(async (context) => {
      const entries = await context.journal.findByAccount(
        query.accountId,
        limit,
        query.before,
      );

      return entries.flatMap((entry) =>
        entry.postingsFor(query.accountId).map((posting) => ({
          entryId: entry.id,
          type: entry.metadata.type,
          occurredAt: entry.occurredAt.toISOString(),
          direction: posting.direction,
          amount: posting.amount.toDecimalString(),
          currency: posting.currency.code,
          counterparties: entry
            .involvedAccountIds()
            .filter((id) => id !== query.accountId),
          reference: entry.metadata.reference,
        })),
      );
    });
  }
}
