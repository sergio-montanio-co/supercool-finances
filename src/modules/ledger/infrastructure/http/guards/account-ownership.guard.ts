import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import type { UnitOfWork } from '../../../domain/ports/unit-of-work';
import { UNIT_OF_WORK } from '../../../ledger.tokens';

export const OWNED_ACCOUNT_FIELDS = 'ledger:owned-account-fields';

// Names the request fields that must belong to the caller, so the rule sits
// next to the route it protects instead of inside every handler.
export const OwnedAccounts = (...fields: string[]) =>
  SetMetadata(OWNED_ACCOUNT_FIELDS, fields);

@Injectable()
export class AccountOwnershipGuard implements CanActivate {
  constructor(
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const fields = this.reflector.getAllAndOverride<string[]>(
      OWNED_ACCOUNT_FIELDS,
      [context.getHandler(), context.getClass()],
    );
    if (!fields?.length) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const subject = request.user?.sub;
    if (!subject) throw new ForbiddenException();

    const source = {
      ...request.params,
      ...((request.body ?? {}) as object),
    } as Record<string, unknown>;

    const ids = fields
      .map((field) => source[field])
      .filter((value): value is string => typeof value === 'string');

    if (ids.length === 0) return true;

    const accounts = await this.unitOfWork.withTransaction((ledger) =>
      ledger.accounts.findByIds(ids),
    );

    for (const id of ids) {
      const account = accounts.get(id);
      // 403 whether it is missing or someone else's: distinguishing the two
      // would let a caller enumerate which accounts exist.
      if (!account || account.ownerId !== subject) {
        throw new ForbiddenException(
          'The account does not exist or does not belong to you',
        );
      }
    }

    return true;
  }
}
