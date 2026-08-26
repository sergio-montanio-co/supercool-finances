import { useEffect, useRef, type RefObject } from 'react';

// Sends the reader to the row that just changed, then leaves a ring on it long
// enough to be found again after the scroll settles.
export function useSpotlight<T extends HTMLElement>(
  active: boolean,
): RefObject<T | null> {
  const ref = useRef<T>(null);

  useEffect(() => {
    const node = ref.current;
    if (!active || !node) return;

    // jsdom has no layout, so it ships no scrollIntoView.
    if (typeof node.scrollIntoView !== 'function') return;

    // A smooth scroll is an animation, and this one is not covered by
    // `<MotionConfig reducedMotion="user">` — the browser will not ask.
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    node.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }, [active]);

  return ref;
}
