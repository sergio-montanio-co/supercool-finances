import { useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';

import type { Quote } from './api/types';
import { EXPIRED, quoteLifeAt, type QuoteLife } from './quote-clock';

// How many positions the ring can actually show. Emitting a state change per
// animation frame would re-render the page 60 times a second to move an arc by
// a third of a degree; one per distinguishable step is the same picture.
const RING_STEPS = 360;

// A requestAnimationFrame clock, not a setInterval counter. rAF pauses while
// the tab is hidden, which is the behaviour we want: nothing accumulates while
// the tab sleeps, and the first frame after it wakes recomputes the remaining
// life straight from `expiresAt`. A quote that died during the sleep comes back
// already expired instead of counting down from where it left off.
export function useQuoteLife(quote: Quote | null): QuoteLife {
  const reducedMotion = useReducedMotion();
  const quotedAt = quote?.quotedAt;
  const expiresAt = quote?.expiresAt;

  const [life, setLife] = useState<QuoteLife>(() =>
    quote ? quoteLifeAt(quote, Date.now()) : EXPIRED,
  );

  useEffect(() => {
    if (quotedAt === undefined || expiresAt === undefined) {
      setLife(EXPIRED);
      return;
    }

    const window = { quotedAt, expiresAt };
    let frame = 0;
    let lastStep = -1;

    const tick = (): void => {
      const next = quoteLifeAt(window, Date.now());
      // Reduced motion shows a numeral, so a second is the smallest step that
      // changes anything on screen.
      const step =
        reducedMotion === true
          ? next.secondsRemaining
          : Math.round(next.fraction * RING_STEPS);

      // Expiry always emits: it is the frame that disables the confirm button,
      // and it must not be swallowed by landing on the same step as the last.
      if (step !== lastStep || next.expired) {
        lastStep = step;
        setLife(next);
      }

      if (!next.expired) frame = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      cancelAnimationFrame(frame);
    };
  }, [expiresAt, quotedAt, reducedMotion]);

  return life;
}
