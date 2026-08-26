import type { Transition, Variants } from 'motion/react';

// Shared timings. Components import from here rather than inventing their own,
// so the whole app decelerates the same way. Every value below degrades to an
// instant state change under `prefers-reduced-motion` — `<MotionConfig
// reducedMotion="user">` at the root does that for us.
export const durations = {
  instant: 0.08,
  fast: 0.15,
  normal: 0.22,
  slow: 0.4,
  // Long enough to read a number climbing, short enough not to wait on it.
  rollUp: 0.5,
} as const;

export const springs = {
  // Default for anything that moves in the layout.
  gentle: { type: 'spring', stiffness: 260, damping: 30, mass: 0.8 },
  // For small controls that should feel immediate.
  snappy: { type: 'spring', stiffness: 420, damping: 32, mass: 0.6 },
  // A balance counting up. Slightly underdamped, so the figure arrives the way
  // a counter does instead of easing to a stop.
  rollUp: { type: 'spring', stiffness: 150, damping: 26, mass: 1 },
} satisfies Record<string, Transition>;

export const easings = {
  out: [0.16, 1, 0.3, 1],
} as const;

// Route transition: 150ms fade with an 8px rise.
export const routeTransition: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: durations.fast, ease: easings.out },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: durations.instant, ease: 'linear' },
  },
};

// Lists that stream in: children arrive a beat after one another.
export const stagger: Variants = {
  initial: {},
  animate: { transition: { staggerChildren: 0.04 } },
};

export const listItem: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: springs.gentle },
};

// A statement line that arrived after the list was already on screen: in from
// above, while `layout` on its siblings makes the rows below slide down.
export const statementRow: Variants = {
  initial: { opacity: 0, y: -14 },
  animate: { opacity: 1, y: 0, transition: springs.gentle },
  exit: { opacity: 0, transition: { duration: durations.fast } },
};

// How long a newly arrived row stays tinted. Long enough to catch the eye
// after a movement, short enough that the row is readable by the time it is
// read.
export const FLASH_SECONDS = 1.1;
export const FLASH_MS = FLASH_SECONDS * 1000;

// The integrity banner changing its mind. Turning the card over is the report
// being re-read; the single shake is the only alarm this app raises, and it
// fires on the way into a break *and* on the way back out — a book that has
// just been proved sound is news too.
export const verdictFlip = {
  rotateX: [0, -88, 0],
  x: [0, -10, 9, -6, 4, 0],
} as const;

export const verdictFlipTransition: Transition = {
  duration: 0.62,
  ease: easings.out,
};

// How long a row the reader was just sent to keeps its ring.
export const SPOTLIGHT_MS = 2400;
