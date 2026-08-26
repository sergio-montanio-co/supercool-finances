import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { DomainError } from '@/shared/kernel/domain-error';

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance: string;
  traceId: string;
  errors?: Record<string, string[]>;
}

// The single place where a business outcome becomes a status code. The domain
// throws meaning; this table decides how the web expresses it.
const STATUS_BY_CODE: Readonly<Record<string, number>> = {
  NON_POSITIVE_AMOUNT: HttpStatus.BAD_REQUEST,
  INVALID_DIRECTION: HttpStatus.BAD_REQUEST,
  INVALID_ACCOUNT_REFERENCE: HttpStatus.BAD_REQUEST,
  INVALID_EXCHANGE_RATE: HttpStatus.BAD_REQUEST,
  UNSUPPORTED_CURRENCY_PAIR: HttpStatus.BAD_REQUEST,
  SAME_CURRENCY_QUOTE: HttpStatus.BAD_REQUEST,

  UNKNOWN_ACCOUNT: HttpStatus.NOT_FOUND,
  ENTRY_NOT_FOUND: HttpStatus.NOT_FOUND,
  QUOTE_NOT_FOUND: HttpStatus.NOT_FOUND,

  ACCOUNT_FROZEN_ERROR: HttpStatus.CONFLICT,
  ACCOUNT_CLOSED_ERROR: HttpStatus.CONFLICT,
  ENTRY_ALREADY_REVERSED: HttpStatus.CONFLICT,
  IDEMPOTENT_REQUEST_IN_FLIGHT: HttpStatus.CONFLICT,
  // 409: retrying with a fresh quote is the correct next step.
  QUOTE_EXPIRED: HttpStatus.CONFLICT,
  QUOTE_ALREADY_USED: HttpStatus.CONFLICT,

  CURRENCY_MISMATCH: HttpStatus.UNPROCESSABLE_ENTITY,
  CURRENCY_NOT_ACCEPTED_ERROR: HttpStatus.UNPROCESSABLE_ENTITY,
  INSUFFICIENT_FUNDS: HttpStatus.UNPROCESSABLE_ENTITY,
  SAME_ACCOUNT_TRANSFER: HttpStatus.UNPROCESSABLE_ENTITY,
  IDEMPOTENCY_CONFLICT: HttpStatus.UNPROCESSABLE_ENTITY,
  QUOTE_CURRENCY_MISMATCH: HttpStatus.UNPROCESSABLE_ENTITY,

  // Reaching any of these means an invariant was bypassed, not that the caller
  // did something wrong.
  UNBALANCED_ENTRY: HttpStatus.INTERNAL_SERVER_ERROR,
  ENTRY_TOO_SMALL: HttpStatus.INTERNAL_SERVER_ERROR,
  INVALID_STORED_VALUE: HttpStatus.INTERNAL_SERVER_ERROR,
  INCOMPLETE_EXCHANGE_RATE: HttpStatus.INTERNAL_SERVER_ERROR,
  LEDGER_INTEGRITY_VIOLATION: HttpStatus.INTERNAL_SERVER_ERROR,
};

const titleOf = (code: string): string =>
  code
    .toLowerCase()
    .replace(/_error$/, '')
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());

@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const problem = this.toProblem(exception, request);

    if (problem.status >= 500) {
      this.logger.error(
        { traceId: problem.traceId, path: problem.instance },
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    response
      .status(problem.status)
      .type('application/problem+json')
      .json(problem);
  }

  private toProblem(exception: unknown, request: Request): ProblemDetails {
    const traceId = request.requestId ?? 'unknown';
    const instance = request.originalUrl;

    if (exception instanceof DomainError) {
      const status =
        STATUS_BY_CODE[exception.code] ?? HttpStatus.INTERNAL_SERVER_ERROR;

      if (STATUS_BY_CODE[exception.code] === undefined) {
        // An unmapped code is a gap in our thinking, not the caller's mistake.
        this.logger.warn(`Unmapped domain error code: ${exception.code}`);
      }

      return {
        type: `/errors/${exception.code.toLowerCase().replace(/_/g, '-')}`,
        title: titleOf(exception.code),
        status,
        detail: status >= 500 ? undefined : exception.message,
        instance,
        traceId,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const body =
        typeof payload === 'string'
          ? { message: payload }
          : (payload as Record<string, unknown>);

      return {
        type: `/errors/${String(status)}`,
        title: exception.name.replace(/Exception$/, ''),
        status,
        detail: Array.isArray(body.message)
          ? undefined
          : (body.message as string | undefined),
        instance,
        traceId,
        errors: Array.isArray(body.message)
          ? { body: body.message as string[] }
          : undefined,
      };
    }

    // Nothing about an unexpected failure reaches the client beyond the trace
    // id, which is enough to find it in the logs.
    return {
      type: '/errors/internal',
      title: 'Internal Server Error',
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      instance,
      traceId,
    };
  }
}
