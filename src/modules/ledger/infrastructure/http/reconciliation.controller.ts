import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { RequiredScopes, ScopesGuard } from '@/modules/iam/scopes.guard';
import {
  AUTHENTICATED_PROBLEMS,
  ApiProblemResponses,
  INTERNAL_PROBLEM,
} from '@/shared/http/api-problem.decorator';

import { ReconcileHandler } from '../../application/queries/reconcile';
import { ReconciliationResponse } from './dto/responses.dto';

// Operational, not customer-facing: it exposes the whole book, so it sits
// behind a scope no customer token carries.
@ApiTags('Reconciliation')
@ApiBearerAuth('access-token')
@Controller({ path: 'reconciliation', version: '1' })
@UseGuards(ScopesGuard)
@RequiredScopes('ledger:audit')
export class ReconciliationController {
  constructor(private readonly reconcile: ReconcileHandler) {}

  @Get()
  @ApiOperation({
    summary: 'Prove the book is sound',
    description:
      'Runs three independent checks inside one transaction, so the report ' +
      'describes a single consistent moment rather than three slightly ' +
      'different ones: a per-currency trial balance (debits against credits), ' +
      'stored balances against balances recomputed from the postings, and ' +
      'verification of the tamper-evident hash chain. The FX position is ' +
      'reported alongside them but never counted as a break — an open ' +
      'position is the business, not a fault.\n\n' +
      '**Requires the `ledger:audit` scope.** This endpoint exposes the whole ' +
      'book, so it is operational rather than customer-facing: a customer ' +
      'token does not carry the scope and receives 403.',
  })
  @ApiOkResponse({
    description:
      '`status` is BALANCED when `breakCount` is zero and BREAKS_FOUND ' +
      'otherwise. A report is still 200 when it finds breaks — the request ' +
      'succeeded; it is the ledger that did not.',
    type: ReconciliationResponse,
  })
  @ApiProblemResponses(
    ...AUTHENTICATED_PROBLEMS,
    {
      status: 403,
      description:
        'The token is missing the `ledger:audit` scope. A customer token gets ' +
        'this.',
    },
    INTERNAL_PROBLEM,
  )
  run() {
    return this.reconcile.execute();
  }
}
