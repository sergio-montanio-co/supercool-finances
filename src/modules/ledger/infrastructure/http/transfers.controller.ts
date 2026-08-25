import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';

import { CurrentUser } from '@/modules/iam/current-user.decorator';
import type { AccessTokenClaims } from '@/modules/iam/token.service';

import { PostFxTransferHandler } from '../../application/commands/post-fx-transfer';
import { PostTransferHandler } from '../../application/commands/post-transfer';
import { ReverseEntryHandler } from '../../application/commands/reverse-entry';
import { FxTransferDto, ReversalDto, TransferDto } from './dto/money.dto';
import {
  AccountOwnershipGuard,
  OwnedAccounts,
} from './guards/account-ownership.guard';
import { IdempotencyKey } from './idempotency-key.decorator';

@Controller({ path: 'transfers', version: '1' })
@UseGuards(AccountOwnershipGuard)
export class TransfersController {
  constructor(
    private readonly transfers: PostTransferHandler,
    private readonly fxTransfers: PostFxTransferHandler,
    private readonly reversals: ReverseEntryHandler,
  ) {}

  @Post()
  @HttpCode(201)
  @OwnedAccounts('fromAccountId')
  async transfer(
    @IdempotencyKey() idempotencyKey: string,
    @CurrentUser() user: AccessTokenClaims,
    @Body() body: TransferDto,
  ) {
    const outcome = await this.transfers.execute({
      idempotencyKey,
      actorId: user.sub,
      fromAccountId: body.fromAccountId,
      toAccountId: body.toAccountId,
      amount: body.amount,
      reference: body.reference,
    });

    return { ...outcome.result, replayed: outcome.replayed };
  }

  @Post('fx')
  @HttpCode(201)
  @OwnedAccounts('fromAccountId', 'toAccountId')
  async fx(
    @IdempotencyKey() idempotencyKey: string,
    @CurrentUser() user: AccessTokenClaims,
    @Body() body: FxTransferDto,
  ) {
    const outcome = await this.fxTransfers.execute({
      idempotencyKey,
      actorId: user.sub,
      fromAccountId: body.fromAccountId,
      toAccountId: body.toAccountId,
      fromAmount: body.fromAmount,
      rate: body.rate,
      toCurrency: body.toCurrency,
      reference: body.reference,
    });

    return { ...outcome.result, replayed: outcome.replayed };
  }

  @Post('reversals')
  @HttpCode(201)
  async reverse(
    @IdempotencyKey() idempotencyKey: string,
    @CurrentUser() user: AccessTokenClaims,
    @Body() body: ReversalDto,
  ) {
    const outcome = await this.reversals.execute({
      idempotencyKey,
      actorId: user.sub,
      entryId: body.entryId,
      reason: body.reason,
    });

    return { ...outcome.result, replayed: outcome.replayed };
  }
}
