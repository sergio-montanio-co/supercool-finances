import { useCallback, useEffect, useRef, useState } from 'react';

// Copy-to-clipboard with a short-lived "copied" flag for the affordance.
export function useCopy(resetAfterMs = 1200): {
  copied: boolean;
  copy: (value: string) => void;
} {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = useCallback(
    (value: string) => {
      void navigator.clipboard
        ?.writeText(value)
        .then(() => {
          setCopied(true);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            setCopied(false);
          }, resetAfterMs);
        })
        .catch(() => {
          // Clipboard access is a permission, not a guarantee. Nothing here is
          // worth interrupting the user over.
        });
    },
    [resetAfterMs],
  );

  return { copied, copy };
}
