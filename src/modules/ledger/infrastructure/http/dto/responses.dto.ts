import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { MoneyDto } from './money.dto';

/**
 * Response schemas for the ledger routes.
 *
 * Documentation only: the handlers return plain objects and keep doing so.
 * These classes stand alone by design — `infrastructure/http/` may not reach
 * into `domain/`, so nothing here re-exports a domain type.
 *
 * Every monetary field is a **decimal string**, never a number. A JSON number
 * is a float, and a float is exactly how a ledger loses a cent.
 */

/** Resulting balance per account touched, keyed by account id. */
const BALANCES = {
  type: 'object',
  description:
    'Resulting balance of every account the entry touched, keyed by account ' +
    'id. Decimal strings, signed.',
  additionalProperties: { type: 'string', example: '100.00' },
  example: {
    'customer:ana:USD': '-1700.00',
    'customer:ben:USD': '1700.00',
  },
} as const;

const REPLAYED = {
  type: 'boolean',
  description:
    'True when this response was replayed from a previously stored result ' +
    'for the same Idempotency-Key. No money moved on this request.',
  example: false,
} as const;

export class TransferResponse {
  @ApiProperty({ type: 'string', format: 'uuid' })
  entryId!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    example: '2026-08-25T12:34:56.000Z',
  })
  postedAt!: string;

  @ApiProperty({ type: MoneyDto, description: 'The amount that moved.' })
  amount!: MoneyDto;

  @ApiProperty(BALANCES)
  balances!: Record<string, string>;

  @ApiProperty(REPLAYED)
  replayed!: boolean;
}

export class FxTransferResponse {
  @ApiProperty({ type: 'string', format: 'uuid' })
  entryId!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    example: '2026-08-25T12:34:56.000Z',
  })
  postedAt!: string;

  @ApiProperty({
    type: MoneyDto,
    description: 'Debited from the source account, in its own currency.',
  })
  sent!: MoneyDto;

  @ApiProperty({
    type: MoneyDto,
    description: 'Credited to the destination account, after conversion.',
  })
  received!: MoneyDto;

  @ApiProperty({
    type: 'string',
    description: 'The rate actually applied, as a decimal string.',
    example: '17.05000000',
  })
  rate!: string;

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    description: 'The quote this entry was priced at. Now spent.',
  })
  quoteId!: string;

  @ApiProperty(BALANCES)
  balances!: Record<string, string>;

  @ApiProperty(REPLAYED)
  replayed!: boolean;
}

export class QuoteResponse {
  @ApiProperty({ type: 'string', format: 'uuid' })
  quoteId!: string;

  @ApiProperty({ type: 'string', example: 'USD' })
  fromCurrency!: string;

  @ApiProperty({ type: 'string', example: 'MXN' })
  toCurrency!: string;

  @ApiProperty({
    type: 'string',
    description: 'The committed rate, as a decimal string with 8 decimals.',
    example: '17.05000000',
  })
  rate!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    example: '2026-08-25T12:34:56.000Z',
  })
  quotedAt!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    description: 'After this instant the quote is refused.',
    example: '2026-08-25T12:39:56.000Z',
  })
  expiresAt!: string;

  @ApiProperty({
    type: 'integer',
    description: 'Seconds left at the moment the response was built.',
    example: 300,
  })
  expiresInSeconds!: number;
}

export class CashMovementResponse {
  @ApiProperty({ type: 'string', format: 'uuid' })
  entryId!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    example: '2026-08-25T12:34:56.000Z',
  })
  postedAt!: string;

  @ApiProperty({ type: MoneyDto, description: 'The amount that moved.' })
  amount!: MoneyDto;

  @ApiProperty({
    type: 'string',
    description: 'Resulting balance of the account, as a decimal string.',
    example: '100.00',
  })
  balance!: string;

  @ApiProperty(REPLAYED)
  replayed!: boolean;
}

export class ReversalResponse {
  @ApiProperty({
    type: 'string',
    format: 'uuid',
    description: 'Id of the compensating entry that was written.',
  })
  entryId!: string;

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    description:
      'Id of the entry this one reverses. The original is never modified — ' +
      'the ledger is append-only.',
  })
  reversalOf!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    example: '2026-08-25T12:34:56.000Z',
  })
  postedAt!: string;

  @ApiProperty(BALANCES)
  balances!: Record<string, string>;

  @ApiProperty(REPLAYED)
  replayed!: boolean;
}

export class BalanceResponse {
  @ApiProperty({ type: 'string', example: 'customer:ana:USD' })
  accountId!: string;

  @ApiProperty({
    type: 'string',
    description: 'Decimal string, signed. Never a JSON number.',
    example: '100.00',
  })
  balance!: string;

  @ApiProperty({ type: 'string', example: 'USD' })
  currency!: string;
}

export class StatementLineResponse {
  @ApiProperty({ type: 'string', format: 'uuid' })
  entryId!: string;

  @ApiProperty({
    type: 'string',
    description: 'Entry type, e.g. TRANSFER, FX_TRANSFER, DEPOSIT, WITHDRAWAL.',
    example: 'TRANSFER',
  })
  type!: string;

  @ApiProperty({
    type: 'string',
    format: 'date-time',
    example: '2026-08-25T12:34:56.000Z',
  })
  occurredAt!: string;

  @ApiProperty({
    type: 'string',
    description: 'Side of this account’s posting.',
    enum: ['DEBIT', 'CREDIT'],
    example: 'DEBIT',
  })
  direction!: string;

  @ApiProperty({
    type: 'string',
    description: 'Absolute amount of the posting, as a decimal string.',
    example: '100.00',
  })
  amount!: string;

  @ApiProperty({ type: 'string', example: 'USD' })
  currency!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'string' },
    description: 'Every other account the entry touched.',
    example: ['customer:ben:USD'],
  })
  counterparties!: string[];

  @ApiPropertyOptional({ type: 'string', example: 'invoice-42' })
  reference?: string;
}

export class LedgerCountsResponse {
  @ApiProperty({ type: 'integer', example: 128 })
  entries!: number;

  @ApiProperty({ type: 'integer', example: 264 })
  postings!: number;

  @ApiProperty({ type: 'integer', example: 12 })
  accounts!: number;
}

export class TrialBalanceLineResponse {
  @ApiProperty({ type: 'string', example: 'USD' })
  currency!: string;

  @ApiProperty({ type: 'string', example: '1700.00' })
  debits!: string;

  @ApiProperty({ type: 'string', example: '1700.00' })
  credits!: string;

  @ApiProperty({
    type: 'string',
    description: 'debits − credits. Zero on a sound book.',
    example: '0.00',
  })
  difference!: string;

  @ApiProperty({ type: 'boolean', example: true })
  balanced!: boolean;
}

export class BalanceDiscrepancyResponse {
  @ApiProperty({ type: 'string', example: 'customer:ana:USD' })
  accountId!: string;

  @ApiProperty({ type: 'string', example: 'USD' })
  currency!: string;

  @ApiProperty({
    type: 'string',
    description: 'The balance currently stored for the account.',
    example: '100.00',
  })
  materialised!: string;

  @ApiProperty({
    type: 'string',
    description: 'The balance recomputed by summing the postings.',
    example: '90.00',
  })
  recomputed!: string;

  @ApiProperty({
    type: 'string',
    description: 'materialised − recomputed.',
    example: '10.00',
  })
  difference!: string;
}

export class ChainBreakResponse {
  @ApiProperty({ type: 'string', format: 'uuid' })
  entryId!: string;

  @ApiProperty({ type: 'integer', example: 42 })
  sequence!: number;

  @ApiProperty({
    type: 'string',
    description:
      'CONTENT_ALTERED — a row no longer matches its own hash, so somebody ' +
      'edited an entry. LINK_BROKEN — a row no longer matches its ' +
      'predecessor’s hash, so somebody removed or reordered one.',
    enum: ['CONTENT_ALTERED', 'LINK_BROKEN'],
    example: 'CONTENT_ALTERED',
  })
  reason!: string;

  @ApiProperty({ type: 'string', description: 'The hash the chain requires.' })
  expected!: string;

  @ApiProperty({ type: 'string', description: 'The hash actually stored.' })
  found!: string;
}

export class ChainVerificationResponse {
  @ApiProperty({ type: 'integer', example: 128 })
  entriesVerified!: number;

  @ApiProperty({
    type: [ChainBreakResponse],
    description: 'Empty on an untampered ledger.',
  })
  breaks!: ChainBreakResponse[];
}

export class FxPositionResponse {
  @ApiProperty({ type: 'string', example: 'system:fx_clearing:USD' })
  accountId!: string;

  @ApiProperty({ type: 'string', example: 'USD' })
  currency!: string;

  @ApiProperty({
    type: 'string',
    description: 'Decimal string, signed.',
    example: '-1700.00',
  })
  balance!: string;
}

export class ReconciliationResponse {
  @ApiProperty({
    type: 'string',
    description: 'BREAKS_FOUND whenever `breakCount` is non-zero.',
    enum: ['BALANCED', 'BREAKS_FOUND'],
    example: 'BALANCED',
  })
  status!: string;

  @ApiProperty({ type: LedgerCountsResponse })
  counts!: LedgerCountsResponse;

  @ApiProperty({
    type: [TrialBalanceLineResponse],
    description:
      'Debits against credits, per currency, straight from postings.',
  })
  trialBalance!: TrialBalanceLineResponse[];

  @ApiProperty({
    type: [BalanceDiscrepancyResponse],
    description:
      'Accounts where the stored balance and the recomputed one disagree. ' +
      'Empty on a sound book.',
  })
  balanceDiscrepancies!: BalanceDiscrepancyResponse[];

  @ApiProperty({ type: ChainVerificationResponse })
  chain!: ChainVerificationResponse;

  @ApiProperty({
    type: [FxPositionResponse],
    description:
      'What the FX desk is holding on each side of its exchanges. Reported, ' +
      'never flagged: an open FX position is the business, not a fault.',
  })
  fxPosition!: FxPositionResponse[];

  @ApiProperty({
    type: 'integer',
    description:
      'Unbalanced currencies + balance discrepancies + hash-chain breaks.',
    example: 0,
  })
  breakCount!: number;
}
