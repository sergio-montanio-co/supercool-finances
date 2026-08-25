import {
  BadRequestException,
  ExecutionContext,
  createParamDecorator,
} from '@nestjs/common';
import type { Request } from 'express';

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

export const IdempotencyKey = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const value = context
      .switchToHttp()
      .getRequest<Request>()
      .header(IDEMPOTENCY_KEY_HEADER);

    if (!value || value.trim().length < 8 || value.length > 200) {
      throw new BadRequestException(
        `${IDEMPOTENCY_KEY_HEADER} header is required and must be 8-200 characters`,
      );
    }

    return value.trim();
  },
);
