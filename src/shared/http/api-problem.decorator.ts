import { applyDecorators } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';

import { ProblemDetailsDto } from './dto/problem-details.dto';

export interface ApiProblem {
  status: number;
  description: string;
}

/**
 * Documents failures as RFC 9457 problem details under
 * `application/problem+json` — the media type `ProblemDetailsFilter` actually
 * writes. `@ApiResponse({ type })` would advertise `application/json`, which
 * is not what a client receives.
 */
export const ApiProblemResponses = (...problems: ApiProblem[]) =>
  applyDecorators(
    ApiExtraModels(ProblemDetailsDto),
    ...problems.map((problem) =>
      ApiResponse({
        status: problem.status,
        description: problem.description,
        content: {
          'application/problem+json': {
            schema: { $ref: getSchemaPath(ProblemDetailsDto) },
          },
        },
      }),
    ),
  );

/** Every route behind `JwtAuthGuard` and the subject throttler answers these. */
export const AUTHENTICATED_PROBLEMS: readonly ApiProblem[] = [
  {
    status: 401,
    description: 'The bearer token is missing, malformed, or expired.',
  },
  {
    status: 429,
    description:
      'Rate limit exceeded. Authenticated callers are limited per token ' +
      'subject, not per IP.',
  },
];

/**
 * An invariant was bypassed — `UNBALANCED_ENTRY`,
 * `LEDGER_INTEGRITY_VIOLATION`, `INVALID_STORED_VALUE`. The caller did nothing
 * wrong, and the body carries no `detail`: only the trace id.
 */
export const INTERNAL_PROBLEM: ApiProblem = {
  status: 500,
  description:
    'An invariant was bypassed (UNBALANCED_ENTRY, LEDGER_INTEGRITY_VIOLATION, ' +
    'INVALID_STORED_VALUE). The caller did nothing wrong. Carries no `detail` — ' +
    'the trace id is enough to find the request in the logs.',
};
