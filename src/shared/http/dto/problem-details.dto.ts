import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import type { ProblemDetails } from '../problem-details.filter';

/**
 * OpenAPI mirror of the payload `ProblemDetailsFilter` writes.
 *
 * `implements ProblemDetails` is the point of this class: it is documentation,
 * but documentation the compiler checks. If the filter's shape changes and this
 * class does not, the build fails here rather than in a reader's expectations.
 */
export class ProblemDetailsDto implements ProblemDetails {
  @ApiProperty({
    type: 'string',
    description:
      'Stable identifier for the failure. Domain errors render their code as ' +
      'a slug (`/errors/insufficient-funds`); framework errors render their ' +
      'status (`/errors/400`).',
    example: '/errors/insufficient-funds',
  })
  type!: string;

  @ApiProperty({
    type: 'string',
    description: 'Short, human-readable summary of the failure.',
    example: 'Insufficient funds',
  })
  title!: string;

  @ApiProperty({
    type: 'integer',
    description: 'HTTP status code, repeated here per RFC 9457.',
    example: 422,
  })
  status!: number;

  @ApiPropertyOptional({
    type: 'string',
    description:
      'Explanation specific to this occurrence. Always absent on a 5xx: an ' +
      'internal message is not the client’s to read.',
    example:
      'Account customer:sergio:USD has 10.00 available and cannot fund 25.00',
  })
  detail?: string;

  @ApiProperty({
    type: 'string',
    description: 'The URI this problem occurred at.',
    example: '/v1/transfers',
  })
  instance!: string;

  @ApiProperty({
    type: 'string',
    description:
      'Correlates the response with the server logs. On a 5xx it is the only ' +
      'thing the client is given, and it is enough to find the request.',
    example: '3f9c1e2a-8b7d-4c1e-9a2f-6d5b4c3a2e1f',
  })
  traceId!: string;

  @ApiPropertyOptional({
    type: 'object',
    description:
      'Field-level validation messages, present only when the global ' +
      'ValidationPipe rejected the body.',
    additionalProperties: { type: 'array', items: { type: 'string' } },
    example: { body: ['amount.amount must be a positive decimal string'] },
  })
  errors?: Record<string, string[]>;
}
