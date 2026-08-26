import {
  BadRequestException,
  ExecutionContext,
  createParamDecorator,
} from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import type { Request } from 'express';

const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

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

/**
 * Documents the header the decorator above reads.
 *
 * It is pulled off the request by hand rather than declared as a `@Headers()`
 * argument, so there is no signature for Swagger to infer it from — every
 * route that requires it has to say so explicitly.
 */
export const ApiIdempotencyKey = () =>
  ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Caller-generated key, 8–200 characters. Retrying with the same key ' +
      'returns the original result with `replayed: true` instead of moving ' +
      'money again.',
    schema: { type: 'string', minLength: 8, maxLength: 200 },
    example: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
  });

/** Appended to the description of every route that consumes the header. */
export const IDEMPOTENCY_REPLAY_NOTE =
  'Idempotent: repeating the request with the same `Idempotency-Key` returns ' +
  'the original result with `replayed: true` rather than moving money a ' +
  'second time. The same key with a different body is rejected with ' +
  'IDEMPOTENCY_CONFLICT (422).';
