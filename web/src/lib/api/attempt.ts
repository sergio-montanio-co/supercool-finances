import { ProblemError } from './problem';

// A refusal carried as a value instead of thrown.
//
// Most refusals should throw: they are surprises, and the mutation cache turns
// them into a toast or hands them to a form. A few are not surprises at all —
// a key reused with a changed payload, a quote spent twice — they are the
// thing a screen set out to provoke, and they belong in the render tree beside
// the response they contradict rather than in a toast that slides away while
// the viewer is still reading.
export type Attempt<T> =
  | { outcome: 'answered'; result: T }
  | { outcome: 'refused'; problem: ProblemError };

export async function attempt<T>(send: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { outcome: 'answered', result: await send() };
  } catch (error) {
    // Only the ledger's refusals are results. A transport failure is not a
    // demonstration of anything, it is a broken environment.
    if (error instanceof ProblemError) {
      return { outcome: 'refused', problem: error };
    }
    throw error;
  }
}
