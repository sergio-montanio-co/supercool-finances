import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

@Injectable()
export class SubjectThrottlerGuard extends ThrottlerGuard {
  // Authenticated callers are limited per identity, not per IP: a shared NAT
  // must not let one customer exhaust everyone else's budget.
  protected getTracker(request: Request): Promise<string> {
    return Promise.resolve(request.user?.sub ?? request.ip ?? 'anonymous');
  }
}
