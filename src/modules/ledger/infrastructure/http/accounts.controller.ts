import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';

import { CurrentUser } from '@/modules/iam/current-user.decorator';
import type { AccessTokenClaims } from '@/modules/iam/token.service';

import { PostCashMovementHandler } from '../../application/commands/post-cash-movement';
import { GetBalanceHandler } from '../../application/queries/get-balance';
import { GetStatementHandler } from '../../application/queries/get-statement';
import { AccountIdParam, CashMovementDto } from './dto/money.dto';
import {
  AccountOwnershipGuard,
  OwnedAccounts,
} from './guards/account-ownership.guard';
import { IdempotencyKey } from './idempotency-key.decorator';

@Controller({ path: 'accounts', version: '1' })
@UseGuards(AccountOwnershipGuard)
@OwnedAccounts('accountId')
export class AccountsController {
  constructor(
    private readonly cash: PostCashMovementHandler,
    private readonly balances: GetBalanceHandler,
    private readonly statements: GetStatementHandler,
  ) {}

  @Get(':accountId/balance')
  balance(@Param() params: AccountIdParam) {
    return this.balances.execute({ accountId: params.accountId });
  }

  @Get(':accountId/statement')
  statement(
    @Param() params: AccountIdParam,
    @Query('limit') limit?: string,
    @Query('before') before?: string,
  ) {
    return this.statements.execute({
      accountId: params.accountId,
      limit: limit ? Number(limit) : undefined,
      before: before ? new Date(before) : undefined,
    });
  }

  @Post(':accountId/deposits')
  @HttpCode(201)
  async deposit(
    @IdempotencyKey() idempotencyKey: string,
    @CurrentUser() user: AccessTokenClaims,
    @Param() params: AccountIdParam,
    @Body() body: CashMovementDto,
  ) {
    const outcome = await this.cash.deposit({
      idempotencyKey,
      actorId: user.sub,
      accountId: params.accountId,
      amount: body.amount,
      reference: body.reference,
    });

    return { ...outcome.result, replayed: outcome.replayed };
  }

  @Post(':accountId/withdrawals')
  @HttpCode(201)
  async withdraw(
    @IdempotencyKey() idempotencyKey: string,
    @CurrentUser() user: AccessTokenClaims,
    @Param() params: AccountIdParam,
    @Body() body: CashMovementDto,
  ) {
    const outcome = await this.cash.withdraw({
      idempotencyKey,
      actorId: user.sub,
      accountId: params.accountId,
      amount: body.amount,
      reference: body.reference,
    });

    return { ...outcome.result, replayed: outcome.replayed };
  }
}
