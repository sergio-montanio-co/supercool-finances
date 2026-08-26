import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * Request and response schemas for the demo-only tamper route.
 *
 * Kept in its own file rather than folded into `money.dto.ts` so that deleting
 * the demo endpoint is deleting files, not editing them.
 */

const TAMPER_KINDS = [
  'EDIT_BALANCE',
  'EDIT_POSTING',
  'DELETE_ENTRY',
] as const;

type TamperKind = (typeof TAMPER_KINDS)[number];

export class TamperDto {
  @ApiProperty({
    enum: TAMPER_KINDS,
    description:
      'Which attack to simulate.\n\n' +
      '- `EDIT_BALANCE` — adds 50.00 to a stored account balance without ' +
      'writing a posting to justify it. Needs nothing but an `UPDATE`: ' +
      '`account_balances` carries no append-only trigger.\n' +
      '- `EDIT_POSTING` — raises `amount_minor` on one leg of an entry by ' +
      '50.00, so the entry no longer balances and no longer hashes to what ' +
      'is stored.\n' +
      '- `DELETE_ENTRY` — removes an entry and everything that references it, ' +
      'leaving the next entry pointing at a predecessor that is gone.',
    example: 'EDIT_BALANCE',
  })
  @IsIn(TAMPER_KINDS, {
    message: `kind must be one of: ${TAMPER_KINDS.join(', ')}`,
  })
  kind!: TamperKind;

  @ApiPropertyOptional({
    type: 'string',
    maxLength: 120,
    description:
      'What to break: an account id for `EDIT_BALANCE`, a journal entry id ' +
      'for `EDIT_POSTING` and `DELETE_ENTRY`. Optional in the schema only ' +
      'because it is absent from a malformed request — every kind requires ' +
      'one, and omitting it answers 400.',
    example: 'customer:sergio:USD',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[A-Za-z0-9:_-]+$/, { message: 'target has an invalid format' })
  target?: string;
}

export class TamperResponse {
  @ApiProperty({ enum: TAMPER_KINDS })
  kind!: TamperKind;

  @ApiProperty({
    type: 'string',
    description: 'The account or entry that was broken.',
    example: 'customer:sergio:USD',
  })
  target!: string;

  @ApiProperty({
    type: 'string',
    description:
      'What was done to it, in plain words, so the reconciliation report can ' +
      'be read against a stated expectation rather than a guess.',
    example:
      'Added 50.00 USD to the stored balance of customer:sergio:USD without a posting.',
  })
  note!: string;
}
