import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
} from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';

import { AppConfigService } from '@/shared/config';

import { Public } from './jwt-auth.guard';
import { TokenService } from './token.service';

export class IssueTokenDto {
  @IsString()
  @MaxLength(120)
  subject!: string;
}

// Stands in for the identity provider this service would delegate to. It is
// reachable only in demo mode, so production has no token-minting endpoint.
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly tokens: TokenService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post('tokens')
  @HttpCode(201)
  issue(@Body() body: IssueTokenDto) {
    if (!this.config.demoMode) {
      throw new ForbiddenException('Token issuance is disabled');
    }

    return {
      accessToken: this.tokens.sign({ sub: body.subject, scope: ['ledger:write'] }),
      expiresIn: this.config.jwt.ttlSeconds,
      tokenType: 'Bearer',
    };
  }
}
