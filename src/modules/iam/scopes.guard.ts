import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

const REQUIRED_SCOPES = 'iam:required-scopes';

export const RequiredScopes = (...scopes: string[]) =>
  SetMetadata(REQUIRED_SCOPES, scopes);

@Injectable()
export class ScopesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_SCOPES,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;

    const granted = context.switchToHttp().getRequest<Request>().user?.scope ?? [];
    if (required.every((scope) => granted.includes(scope))) return true;

    throw new ForbiddenException('The token is missing a required scope');
  }
}
