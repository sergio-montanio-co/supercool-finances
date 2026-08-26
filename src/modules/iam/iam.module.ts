import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { JwtAuthGuard } from './jwt-auth.guard';
import { SubjectThrottlerGuard } from './rate-limit.guard';
import { ScopesGuard } from './scopes.guard';
import { TokenService } from './token.service';

@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    TokenService,
    JwtAuthGuard,
    ScopesGuard,
    SubjectThrottlerGuard,
  ],
  exports: [
    TokenService,
    JwtAuthGuard,
    ScopesGuard,
    SubjectThrottlerGuard,
  ],
})
export class IamModule {}
