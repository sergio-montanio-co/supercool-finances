import { ApiProperty } from '@nestjs/swagger';

export class AccessTokenResponse {
  @ApiProperty({
    type: 'string',
    description: 'Signed JWT. Send it as `Authorization: Bearer <token>`.',
  })
  accessToken!: string;

  @ApiProperty({
    type: 'integer',
    description: 'Lifetime in seconds.',
    example: 900,
  })
  expiresIn!: number;

  @ApiProperty({ type: 'string', example: 'Bearer' })
  tokenType!: string;
}
