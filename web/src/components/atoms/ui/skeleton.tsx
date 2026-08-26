import type * as React from 'react';

import { cn } from '@/lib/utils';

// Shimmer, not a spinner: the shape of the thing that is loading tells the
// reader what to expect. The sweep is a child element rather than a background
// animation so `prefers-reduced-motion` can flatten it to a static block.
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        'relative overflow-hidden rounded-md bg-muted',
        'motion-safe:after:absolute motion-safe:after:inset-0',
        'motion-safe:after:-translate-x-full motion-safe:after:animate-[shimmer_1.6s_infinite]',
        'motion-safe:after:bg-gradient-to-r motion-safe:after:from-transparent motion-safe:after:via-money-300/25 motion-safe:after:to-transparent',
        'motion-safe:after:content-[""]',
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
