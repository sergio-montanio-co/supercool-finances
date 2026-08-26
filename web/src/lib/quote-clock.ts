import type { Quote } from './api/types';

// A quote's remaining life is a function of two timestamps and the current
// time. It is never a counter that something decrements.
//
// The distinction matters: a `setInterval` that subtracts one every second is
// wrong the moment the tab is backgrounded, because browsers throttle timers
// in hidden tabs and stop them entirely when the machine sleeps. The counter
// comes back reading thirty seconds left on a quote that died two minutes ago,
// and the confirm button is still live. Deriving from `expiresAt` cannot drift,
// because there is nothing accumulating to drift.

export const WARN_SECONDS = 60;
export const DANGER_SECONDS = 15;

export type QuoteUrgency = 'calm' | 'warn' | 'danger' | 'expired';

export interface QuoteLife {
  msRemaining: number;
  // Whole seconds, rounded up: a quote with 200ms left still reads "1".
  secondsRemaining: number;
  // 1 at issue, 0 at expiry. What the ring draws.
  fraction: number;
  urgency: QuoteUrgency;
  expired: boolean;
}

export const EXPIRED: QuoteLife = {
  msRemaining: 0,
  secondsRemaining: 0,
  fraction: 0,
  urgency: 'expired',
  expired: true,
};

function urgencyOf(msRemaining: number): QuoteUrgency {
  if (msRemaining <= 0) return 'expired';
  if (msRemaining <= DANGER_SECONDS * 1000) return 'danger';
  if (msRemaining <= WARN_SECONDS * 1000) return 'warn';
  return 'calm';
}

export function quoteLifeAt(
  quote: Pick<Quote, 'quotedAt' | 'expiresAt'>,
  now: number,
): QuoteLife {
  const expiresAt = Date.parse(quote.expiresAt);
  const quotedAt = Date.parse(quote.quotedAt);
  // An unparseable pair is a contract change, not an expiry. Treating it as
  // dead is the safe reading: it disables confirm rather than enabling it.
  if (Number.isNaN(expiresAt) || Number.isNaN(quotedAt)) return EXPIRED;

  const msRemaining = Math.max(0, expiresAt - now);
  const lifetime = expiresAt - quotedAt;

  return {
    msRemaining,
    secondsRemaining: Math.ceil(msRemaining / 1000),
    // A zero-length lifetime would divide by zero; it is already over.
    fraction: lifetime > 0 ? Math.min(1, msRemaining / lifetime) : 0,
    urgency: urgencyOf(msRemaining),
    expired: msRemaining <= 0,
  };
}
