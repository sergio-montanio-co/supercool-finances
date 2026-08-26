import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { Currency } from '@/shared/kernel/currency';

const DECIMAL = /^\d{1,15}(\.\d{1,8})?$/;

export class MoneyDto {
  @ApiProperty({
    type: 'string',
    description:
      'Positive decimal **string**, up to 8 decimal places. Never send a JSON ' +
      'number: a float cannot represent 0.1 exactly, and a ledger that rounds ' +
      'is a ledger that loses money.',
    pattern: DECIMAL.source,
    example: '100.00',
  })
  @Matches(DECIMAL, { message: 'amount must be a positive decimal string' })
  amount!: string;

  @ApiProperty({
    type: 'string',
    description: 'ISO 4217 code.',
    enum: Currency.supportedCurrencies(),
    example: 'USD',
  })
  @IsIn(Currency.supportedCurrencies(), {
    message: `currency must be one of: ${Currency.supportedCurrencies().join(', ')}`,
  })
  currency!: string;
}

export class AccountIdParam {
  @ApiProperty({
    type: 'string',
    maxLength: 120,
    pattern: '^[a-z0-9:_-]+$',
    example: 'customer:ana:USD',
  })
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-z0-9:_-]+$/i, { message: 'accountId has an invalid format' })
  accountId!: string;
}

export class TransferDto {
  @ApiProperty({
    type: 'string',
    maxLength: 120,
    description: 'Debited. Must belong to the caller.',
    example: 'customer:ana:USD',
  })
  @IsString()
  @MaxLength(120)
  fromAccountId!: string;

  @ApiProperty({
    type: 'string',
    maxLength: 120,
    description: 'Credited.',
    example: 'customer:ben:USD',
  })
  @IsString()
  @MaxLength(120)
  toAccountId!: string;

  @ApiProperty({ type: MoneyDto })
  @ValidateNested()
  @Type(() => MoneyDto)
  amount!: MoneyDto;

  @ApiPropertyOptional({
    type: 'string',
    maxLength: 200,
    description: 'Free-text reference carried onto the entry.',
    example: 'invoice-42',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class FxTransferDto {
  @ApiProperty({
    type: 'string',
    maxLength: 120,
    description: 'Debited, in its own currency. Must belong to the caller.',
    example: 'customer:ana:USD',
  })
  @IsString()
  @MaxLength(120)
  fromAccountId!: string;

  @ApiProperty({
    type: 'string',
    maxLength: 120,
    description: 'Credited, in `toCurrency`. Must belong to the caller.',
    example: 'customer:ana:MXN',
  })
  @IsString()
  @MaxLength(120)
  toAccountId!: string;

  @ApiProperty({ type: MoneyDto })
  @ValidateNested()
  @Type(() => MoneyDto)
  fromAmount!: MoneyDto;

  @ApiProperty({
    type: 'string',
    format: 'uuid',
    description:
      'A quote obtained from `POST /v1/quotes`. The rate is read from that ' +
      'quote, never from this request, and the quote is spent by the transfer.',
  })
  @IsUUID()
  quoteId!: string;

  @ApiProperty({
    type: 'string',
    description: 'Currency the destination account is credited in.',
    enum: Currency.supportedCurrencies(),
    example: 'MXN',
  })
  @IsIn(Currency.supportedCurrencies())
  toCurrency!: string;

  @ApiPropertyOptional({
    type: 'string',
    maxLength: 200,
    description: 'Free-text reference carried onto the entry.',
    example: 'invoice-42',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class CashMovementDto {
  @ApiProperty({ type: MoneyDto })
  @ValidateNested()
  @Type(() => MoneyDto)
  amount!: MoneyDto;

  @ApiPropertyOptional({
    type: 'string',
    maxLength: 200,
    description: 'Free-text reference carried onto the entry.',
    example: 'invoice-42',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class ReversalDto {
  @ApiProperty({
    type: 'string',
    format: 'uuid',
    description:
      'The entry to reverse. It is never modified — a compensating entry is written instead.',
  })
  @IsUUID()
  entryId!: string;

  @ApiProperty({
    type: 'string',
    maxLength: 200,
    description: 'Why the reversal was made. Stored on the compensating entry.',
    example: 'duplicate payment',
  })
  @IsString()
  @MaxLength(200)
  reason!: string;
}

export class QuoteRequestDto {
  @ApiProperty({
    type: 'string',
    description: 'Currency being sold.',
    enum: Currency.supportedCurrencies(),
    example: 'USD',
  })
  @IsIn(Currency.supportedCurrencies())
  fromCurrency!: string;

  @ApiProperty({
    type: 'string',
    description: 'Currency being bought. Must differ from `fromCurrency`.',
    enum: Currency.supportedCurrencies(),
    example: 'MXN',
  })
  @IsIn(Currency.supportedCurrencies())
  toCurrency!: string;
}
