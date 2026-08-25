/** A rejected operation: a domain error, or a driver error carrying a SQLSTATE. */
export interface RejectionError extends Error {
  code?: string;
}

/**
 * Runs `work` and returns the error it threw. Fails loudly when nothing is
 * thrown, so a silently-accepted mutation can never read as a passing test.
 */
export async function captureError(
  work: () => Promise<unknown>,
): Promise<RejectionError> {
  try {
    await work();
  } catch (error) {
    return error as RejectionError;
  }

  throw new Error('Expected the operation to be rejected, but it succeeded');
}

/** Postgres SQLSTATE for check_violation, which is what the guard triggers raise. */
export const CHECK_VIOLATION = '23514';
