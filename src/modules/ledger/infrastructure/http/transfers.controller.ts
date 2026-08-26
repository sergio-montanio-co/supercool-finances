import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '@/modules/iam/current-user.decorator';
import { RequiredScopes, ScopesGuard } from '@/modules/iam/scopes.guard';
import type { AccessTokenClaims } from '@/modules/iam/token.service';
import {
  AUTHENTICATED_PROBLEMS,
  ApiProblemResponses,
  INTERNAL_PROBLEM,
} from '@/shared/http/api-problem.decorator';

import { PostFxTransferHandler } from '../../application/commands/post-fx-transfer';
import { PostTransferHandler } from '../../application/commands/post-transfer';
import { ReverseEntryHandler } from '../../application/commands/reverse-entry';
import { FxTransferDto, ReversalDto, TransferDto } from './dto/money.dto';
import {
  FxTransferResponse,
  ReversalResponse,
  TransferResponse,
} from './dto/responses.dto';
import {
  AccountOwnershipGuard,
  OwnedAccounts,
} from './guards/account-ownership.guard';
import {
  ApiIdempotencyKey,
  IDEMPOTENCY_REPLAY_NOTE,
  IdempotencyKey,
} from './idempotency-key.decorator';

@ApiTags('Transfers')
@ApiBearerAuth('access-token')
@Controller({ path: 'transfers', version: '1' })
@UseGuards(AccountOwnershipGuard, ScopesGuard)
export class TransfersController {
  constructor(
    private readonly transfers: PostTransferHandler,
    private readonly fxTransfers: PostFxTransferHandler,
    private readonly reversals: ReverseEntryHandler,
  ) {}

  @Post()
  @HttpCode(201)
  @OwnedAccounts('fromAccountId')
  @ApiOperation({
    summary: 'Move money between two accounts in the same currency',
    description:
      `Writes one balanced double-entry journal entry: the source is debited ` +
      `and the destination credited by the same amount. ${IDEMPOTENCY_REPLAY_NOTE}`,
  })
  @ApiIdempotencyKey()
  @ApiCreatedResponse({
    description: 'The entry was posted, or the original result was replayed.',
    type: TransferResponse,
  })
  @ApiProblemResponses(
    {
      status: 400,
      description:
        'Body failed validation, the Idempotency-Key header is missing or not ' +
        '8–200 characters, or the amount was rejected (NON_POSITIVE_AMOUNT, ' +
        'INVALID_ACCOUNT_REFERENCE).',
    },
    ...AUTHENTICATED_PROBLEMS,
    {
      status: 403,
      description:
        '`fromAccountId` does not exist or does not belong to the caller. The ' +
        'two are deliberately indistinguishable: telling them apart would let ' +
        'a caller enumerate which accounts exist.',
    },
    {
      status: 404,
      description:
        'UNKNOWN_ACCOUNT — an account the entry touches has no balance on file.',
    },
    {
      status: 409,
      description:
        'ACCOUNT_FROZEN or ACCOUNT_CLOSED (the account cannot receive ' +
        'postings), or IDEMPOTENT_REQUEST_IN_FLIGHT (the same key is still ' +
        'executing — retry shortly).',
    },
    {
      status: 422,
      description:
        'INSUFFICIENT_FUNDS, CURRENCY_MISMATCH, CURRENCY_NOT_ACCEPTED, ' +
        'SAME_ACCOUNT_TRANSFER, or IDEMPOTENCY_CONFLICT (same key, different ' +
        'payload).',
    },
    INTERNAL_PROBLEM,
  )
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
  @ApiOperation({
    summary: 'Move money between two accounts in different currencies',
    description:
      `Debits the source in its own currency and credits the destination in ` +
      `\`toCurrency\`, routing both legs through the per-currency FX clearing ` +
      `accounts so the entry stays balanced in every currency it touches. The ` +
      `rate comes from a quote obtained at \`POST /v1/quotes\`, never from this ` +
      `request, and posting spends it. ${IDEMPOTENCY_REPLAY_NOTE}`,
  })
  @ApiIdempotencyKey()
  @ApiCreatedResponse({
    description: 'The entry was posted, or the original result was replayed.',
    type: FxTransferResponse,
  })
  @ApiProblemResponses(
    {
      status: 400,
      description:
        'Body failed validation, the Idempotency-Key header is missing or not ' +
        '8–200 characters, or a value was rejected (NON_POSITIVE_AMOUNT, ' +
        'INVALID_ACCOUNT_REFERENCE).',
    },
    ...AUTHENTICATED_PROBLEMS,
    {
      status: 403,
      description:
        '`fromAccountId` or `toAccountId` does not exist or does not belong to ' +
        'the caller — both sides of an FX transfer must be the caller’s own.',
    },
    {
      status: 404,
      description:
        'UNKNOWN_ACCOUNT — an account the entry touches, including an FX ' +
        'clearing account, has no balance on file — or QUOTE_NOT_FOUND.',
    },
    {
      status: 409,
      description:
        'QUOTE_EXPIRED or QUOTE_ALREADY_USED (request a new quote and retry), ' +
        'ACCOUNT_FROZEN or ACCOUNT_CLOSED, or IDEMPOTENT_REQUEST_IN_FLIGHT ' +
        '(the same key is still executing — retry shortly).',
    },
    {
      status: 422,
      description:
        'INSUFFICIENT_FUNDS, CURRENCY_MISMATCH, CURRENCY_NOT_ACCEPTED, ' +
        'QUOTE_CURRENCY_MISMATCH (the quote prices a different pair), ' +
        'SAME_ACCOUNT_TRANSFER, or IDEMPOTENCY_CONFLICT (same key, different ' +
        'payload).',
    },
    INTERNAL_PROBLEM,
  )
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
      quoteId: body.quoteId,
      toCurrency: body.toCurrency,
      reference: body.reference,
    });

    return { ...outcome.result, replayed: outcome.replayed };
  }

  @Post('reversals')
  @HttpCode(201)
  // A reversal takes an entry id, so there is no account for the ownership
  // guard to check. It is also not a customer action: a customer disputes,
  // an operator posts the correction.
  @RequiredScopes('ledger:reverse')
  @ApiOperation({
    summary: 'Reverse a posted entry',
    description:
      `Writes a compensating entry that undoes the original. The original is ` +
      `never modified — the journal is append-only — and an entry can be ` +
      `reversed at most once. ${IDEMPOTENCY_REPLAY_NOTE}`,
  })
  @ApiIdempotencyKey()
  @ApiCreatedResponse({
    description:
      'The compensating entry was posted, or the original result was replayed.',
    type: ReversalResponse,
  })
  @ApiProblemResponses(
    {
      status: 400,
      description:
        'Body failed validation (`entryId` must be a UUID), or the ' +
        'Idempotency-Key header is missing or not 8–200 characters.',
    },
    ...AUTHENTICATED_PROBLEMS,
    {
      status: 404,
      description: 'ENTRY_NOT_FOUND — no entry with that id.',
    },
    {
      status: 409,
      description:
        'ENTRY_ALREADY_REVERSED (a reversal already exists), ACCOUNT_FROZEN or ' +
        'ACCOUNT_CLOSED, or IDEMPOTENT_REQUEST_IN_FLIGHT.',
    },
    {
      status: 422,
      description:
        'INSUFFICIENT_FUNDS — the counterparty has since spent the money and ' +
        'reversing would take their balance negative — or IDEMPOTENCY_CONFLICT.',
    },
    INTERNAL_PROBLEM,
  )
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
