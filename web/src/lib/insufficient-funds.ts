import { ProblemError, PROBLEM_TYPES } from './api/problem';

// The domain error reads "Account <id> has <available> available and cannot
// fund <requested>". That number is the only place the API states the balance
// on a refusal, and it belongs next to the amount the user typed.
const AVAILABLE = /\bhas\s+(\d+(?:\.\d+)?)\s+available\b/;

export function isInsufficientFunds(error: unknown): boolean {
  return (
    error instanceof ProblemError &&
    error.type === PROBLEM_TYPES.insufficientFunds
  );
}

// Null when the wording changed on the API side; the caller still has a
// refusal to show, just without the figure.
export function availableFromRefusal(error: unknown): string | null {
  if (!isInsufficientFunds(error)) return null;
  const detail = (error as ProblemError).detail ?? '';
  return AVAILABLE.exec(detail)?.[1] ?? null;
}
