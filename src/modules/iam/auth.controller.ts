import {
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ApiProblemResponses } from '@/shared/http/api-problem.decorator';
import { AppConfigService } from '@/shared/config';

import { AccessTokenResponse } from './dto/access-token.dto';
import { IssueTokenDto } from './dto/issue-token.dto';
import { Public } from './jwt-auth.guard';
import { TokenService } from './token.service';

// Stands in for the identity provider this service would delegate to. It is
// reachable only in demo mode, so production has no token-minting endpoint.
@ApiTags('Auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly tokens: TokenService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post('tokens')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Mint an access token (demo mode only)',
    description:
      'Stands in for the identity provider this service would delegate to. ' +
      'It is reachable only when `DEMO_MODE` is on, so a production ' +
      'deployment has no token-minting endpoint at all — the environment ' +
      'schema refuses to boot with `DEMO_MODE=true` under ' +
      '`NODE_ENV=production`.\n\n' +
      'The issued token carries both `ledger:write` and `ledger:audit`, which ' +
      'is a demo convenience: a real customer token would not carry ' +
      '`ledger:audit`. This route needs no bearer token and no ' +
      'Idempotency-Key.',
  })
  @ApiCreatedResponse({ type: AccessTokenResponse })
  @ApiProblemResponses(
    {
      status: 400,
      description: 'Body failed validation — `subject` is required.',
    },
    {
      status: 403,
      description: 'Token issuance is disabled because demo mode is off.',
    },
    {
      status: 429,
      description:
        'Rate limit exceeded. Unauthenticated callers are limited by IP.',
    },
  )
  issue(@Body() body: IssueTokenDto) {
    if (!this.config.demoMode) {
      throw new ForbiddenException('Token issuance is disabled');
    }

    return {
      accessToken: this.tokens.sign({
        sub: body.subject,
        scope: ['ledger:write', 'ledger:reverse', 'ledger:audit'],
      }),
      expiresIn: this.config.jwt.ttlSeconds,
      tokenType: 'Bearer',
    };
  }
}
