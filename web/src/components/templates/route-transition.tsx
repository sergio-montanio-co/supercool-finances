import { AnimatePresence, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';

import { routeTransition } from '@/lib/motion';

// 150ms fade with an 8px rise, keyed on the path. `<MotionConfig
// reducedMotion="user">` at the root turns this into an instant swap for
// anyone who asked for that.
export function RouteTransition({ children }: { children: ReactNode }) {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        variants={routeTransition}
        initial="initial"
        animate="animate"
        exit="exit"
        className="mx-auto w-full max-w-6xl"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
