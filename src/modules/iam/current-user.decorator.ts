import { ExecutionContext, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';

import type { AccessTokenClaims } from './token.service';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AccessTokenClaims;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AccessTokenClaims =>
    context.switchToHttp().getRequest<Request>().user!,
);
