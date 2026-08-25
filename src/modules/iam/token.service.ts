import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { readFileSync } from 'node:fs';

import { AppConfigService } from '@/shared/config';

export interface AccessTokenClaims {
  sub: string;
  scope: string[];
}

@Injectable()
export class TokenService implements OnModuleInit {
  private readonly logger = new Logger(TokenService.name);
  private privateKey!: string;
  private publicKey!: string;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
  ) {}

  onModuleInit(): void {
    // Read once at boot: a missing key should stop the process, not fail the
    // first request that happens to need it.
    this.privateKey = readFileSync(this.config.jwt.privateKeyPath, 'utf8');
    this.publicKey = readFileSync(this.config.jwt.publicKeyPath, 'utf8');
    this.logger.log('Signing keys loaded');
  }

  // RS256 rather than HS256: verification needs only the public key, so a
  // service that checks tokens never has to hold the power to mint them.
  sign(claims: AccessTokenClaims): string {
    return this.jwt.sign(claims, {
      algorithm: 'RS256',
      privateKey: this.privateKey,
      expiresIn: this.config.jwt.ttlSeconds,
      issuer: 'supercool-ledger',
      audience: 'supercool-ledger',
    });
  }

  verify(token: string): AccessTokenClaims {
    return this.jwt.verify<AccessTokenClaims>(token, {
      // Pinned explicitly: accepting whatever the token declares is how "alg:
      // none" and HS256-with-the-public-key attacks work.
      algorithms: ['RS256'],
      publicKey: this.publicKey,
      issuer: 'supercool-ledger',
      audience: 'supercool-ledger',
    });
  }
}
