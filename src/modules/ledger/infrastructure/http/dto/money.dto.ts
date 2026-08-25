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
  @Matches(DECIMAL, { message: 'amount must be a positive decimal string' })
  amount!: string;

  @IsIn(Currency.supportedCurrencies(), {
    message: `currency must be one of: ${Currency.supportedCurrencies().join(', ')}`,
  })
  currency!: string;
}

export class AccountIdParam {
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-z0-9:_-]+$/i, { message: 'accountId has an invalid format' })
  accountId!: string;
}

export class TransferDto {
  @IsString()
  @MaxLength(120)
  fromAccountId!: string;

  @IsString()
  @MaxLength(120)
  toAccountId!: string;

  @ValidateNested()
  @Type(() => MoneyDto)
  amount!: MoneyDto;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class FxTransferDto {
  @IsString()
  @MaxLength(120)
  fromAccountId!: string;

  @IsString()
  @MaxLength(120)
  toAccountId!: string;

  @ValidateNested()
  @Type(() => MoneyDto)
  fromAmount!: MoneyDto;

  @Matches(/^\d{1,10}(\.\d{1,8})?$/, {
    message: 'rate must be a positive decimal with at most 8 decimal places',
  })
  rate!: string;

  @IsIn(Currency.supportedCurrencies())
  toCurrency!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class CashMovementDto {
  @ValidateNested()
  @Type(() => MoneyDto)
  amount!: MoneyDto;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class ReversalDto {
  @IsUUID()
  entryId!: string;

  @IsString()
  @MaxLength(200)
  reason!: string;
}
