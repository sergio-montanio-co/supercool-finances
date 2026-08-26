import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import {
  AUTHENTICATED_PROBLEMS,
  ApiProblemResponses,
  INTERNAL_PROBLEM,
} from '@/shared/http/api-problem.decorator';

import { RequestQuoteHandler } from '../../application/commands/request-quote';
import { QuoteRequestDto } from './dto/money.dto';
import { QuoteResponse } from './dto/responses.dto';

@ApiTags('Quotes')
@ApiBearerAuth('access-token')
@Controller({ path: 'quotes', version: '1' })
export class QuotesController {
  constructor(private readonly quotes: RequestQuoteHandler) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    summary: 'Request a rate for a currency pair',
    description:
      'Returns a rate the bank commits to for a bounded window. The quote is ' +
      'the only way to price `POST /v1/transfers/fx`, so the number the ' +
      'customer was shown is the number the entry is posted at — and it is ' +
      'honoured exactly once. Quoting is not idempotent: every call issues a ' +
      'new quote, because a price is a fresh promise, not a repeated result.',
  })
  @ApiCreatedResponse({ description: 'A live quote.', type: QuoteResponse })
  @ApiProblemResponses(
    {
      status: 400,
      description:
        'Body failed validation, or the pair is unsupported ' +
        '(UNSUPPORTED_CURRENCY_PAIR, SAME_CURRENCY_QUOTE).',
    },
    ...AUTHENTICATED_PROBLEMS,
    INTERNAL_PROBLEM,
  )
  async request(@Body() body: QuoteRequestDto) {
    return this.quotes.execute({
      fromCurrency: body.fromCurrency,
      toCurrency: body.toCurrency,
    });
  }
}
