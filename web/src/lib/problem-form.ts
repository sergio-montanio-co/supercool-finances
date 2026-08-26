import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

import { ProblemError } from './api/problem';

// A 400 with `errors` is the API naming the fields it refused; those belong on
// the inputs, not in a toast. The API buckets class-validator messages under
// `body`, so an unrecognised key is matched to a field by the message's leading
// token ("amount must be ..." -> `amount`). Leftovers land on `root`.
export function applyProblemToForm<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!(error instanceof ProblemError) || !error.hasFieldErrors) return false;

  const unmatched: string[] = [];
  let applied = false;

  const assign = (field: Path<T>, message: string): void => {
    setError(field, { type: 'server', message });
    applied = true;
  };

  for (const [key, messages] of Object.entries(error.errors ?? {})) {
    const named = fields.find((field) => field === key);
    if (named) {
      assign(named, messages.join(' '));
      continue;
    }

    for (const message of messages) {
      const token = message.split(/[\s.]/, 1)[0];
      const guessed = fields.find(
        (field) => field === token || field.split('.')[0] === token,
      );
      if (guessed) assign(guessed, message);
      else unmatched.push(message);
    }
  }

  if (unmatched.length > 0) {
    setError('root' as Path<T>, {
      type: 'server',
      message: unmatched.join(' '),
    });
    applied = true;
  }

  return applied;
}
