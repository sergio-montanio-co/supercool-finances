import { UnitOfWork } from '../../domain/ports/unit-of-work';

export interface GetBalanceQuery {
  accountId: string;
}

export interface BalanceView {
  accountId: string;
  balance: string;
  currency: string;
}

export class GetBalanceHandler {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  execute(query: GetBalanceQuery): Promise<BalanceView> {
    return this.unitOfWork.withTransaction(async (context) => {
      const balance = await context.balances.read(query.accountId);

      return {
        accountId: query.accountId,
        balance: balance.toDecimalString(),
        currency: balance.currency.code,
      };
    });
  }
}
