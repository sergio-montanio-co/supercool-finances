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
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser } from '@/modules/iam/current-user.decorator';
import type { AccessTokenClaims } from '@/modules/iam/token.service';
import type { ApiProblem } from '@/shared/http/api-problem.decorator';
import {
  AUTHENTICATED_PROBLEMS,
  ApiProblemResponses,
  INTERNAL_PROBLEM,
} from '@/shared/http/api-problem.decorator';

import { PostCashMovementHandler } from '../../application/commands/post-cash-movement';
import { GetBalanceHandler } from '../../application/queries/get-balance';
import { GetStatementHandler } from '../../application/queries/get-statement';
import { AccountIdParam, CashMovementDto } from './dto/money.dto';
import {
  BalanceResponse,
  CashMovementResponse,
  StatementLineResponse,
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

/**
 * Every route on this controller is ownership-checked, so a caller asking
 * about somebody else's account is refused before the handler runs.
 */
const NOT_YOURS: ApiProblem = {
  status: 403,
  description:
    'The account does not exist or does not belong to the caller. The two are ' +
    'deliberately indistinguishable: telling them apart would let a caller ' +
    'enumerate which accounts exist.',
};

/** Shared by the two cash routes, which differ only in direction. */
const CASH_MOVEMENT_PROBLEMS: readonly ApiProblem[] = [
  {
    status: 400,
    description:
      'Body failed validation, the Idempotency-Key header is missing or not ' +
      '8–200 characters, or the amount was rejected (NON_POSITIVE_AMOUNT, ' +
      'INVALID_ACCOUNT_REFERENCE).',
  },
  ...AUTHENTICATED_PROBLEMS,
  NOT_YOURS,
  {
    status: 404,
    description:
      'UNKNOWN_ACCOUNT — the account or the settlement account for its ' +
      'currency has no balance on file.',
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
      'INSUFFICIENT_FUNDS, CURRENCY_MISMATCH, CURRENCY_NOT_ACCEPTED, or ' +
      'IDEMPOTENCY_CONFLICT (same key, different payload).',
  },
  INTERNAL_PROBLEM,
];

@ApiTags('Accounts')
@ApiBearerAuth('access-token')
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
  @ApiOperation({
    summary: 'Read an account’s current balance',
    description:
      'Returns the materialised balance. It is maintained in the same ' +
      'transaction as the postings that move it, so it can never disagree ' +
      'with the journal — GET /v1/reconciliation is what proves that.',
  })
  @ApiOkResponse({ type: BalanceResponse })
  @ApiProblemResponses(
    ...AUTHENTICATED_PROBLEMS,
    NOT_YOURS,
    {
      status: 404,
      description: 'UNKNOWN_ACCOUNT — the account has no balance on file.',
    },
    INTERNAL_PROBLEM,
  )
  balance(@Param() params: AccountIdParam) {
    return this.balances.execute({ accountId: params.accountId });
  }

  @Get(':accountId/statement')
  @ApiOperation({
    summary: 'List an account’s postings, newest first',
    description:
      'One line per posting that touches the account, so an entry with two ' +
      'postings on the same account appears twice. Page backwards by passing ' +
      'the `occurredAt` of the oldest line you received as `before`.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Lines to return. Defaults to 50, clamped to 1–200.',
    schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
  })
  @ApiQuery({
    name: 'before',
    required: false,
    description:
      'Only return postings that occurred strictly before this instant.',
    schema: { type: 'string', format: 'date-time' },
    example: '2026-08-25T12:34:56.000Z',
  })
  @ApiOkResponse({ type: [StatementLineResponse] })
  @ApiProblemResponses(...AUTHENTICATED_PROBLEMS, NOT_YOURS, INTERNAL_PROBLEM)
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
  @ApiOperation({
    summary: 'Credit an account with money entering the system',
    description:
      `Debits the settlement account for the currency and credits the ` +
      `account, so the money entering the system is accounted for on both ` +
      `sides. ${IDEMPOTENCY_REPLAY_NOTE}`,
  })
  @ApiIdempotencyKey()
  @ApiCreatedResponse({
    description: 'The entry was posted, or the original result was replayed.',
    type: CashMovementResponse,
  })
  @ApiProblemResponses(...CASH_MOVEMENT_PROBLEMS)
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
  @ApiOperation({
    summary: 'Debit an account for money leaving the system',
    description:
      `The mirror of a deposit: debits the account and credits the settlement ` +
      `account for the currency. Refused with INSUFFICIENT_FUNDS (422) rather ` +
      `than taking the balance negative. ${IDEMPOTENCY_REPLAY_NOTE}`,
  })
  @ApiIdempotencyKey()
  @ApiCreatedResponse({
    description: 'The entry was posted, or the original result was replayed.',
    type: CashMovementResponse,
  })
  @ApiProblemResponses(...CASH_MOVEMENT_PROBLEMS)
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
