import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';

export class IssueTokenDto {
  @ApiProperty({
    type: 'string',
    maxLength: 120,
    description:
      'Identity to mint the token for. Becomes the `sub` claim, which is what ' +
      'account ownership and the rate limiter are both keyed on.',
    example: 'sergio',
  })
  @IsString()
  @MaxLength(120)
  subject!: string;
}
