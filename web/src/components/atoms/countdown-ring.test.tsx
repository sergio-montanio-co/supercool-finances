import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CountdownRing } from './countdown-ring';
import { quoteLifeAt } from '@/lib/quote-clock';

const QUOTED_AT = '2026-08-25T12:00:00.000Z';
const EXPIRES_AT = '2026-08-25T12:02:00.000Z';

const lifeAt = (secondsIn: number) =>
  quoteLifeAt(
    { quotedAt: QUOTED_AT, expiresAt: EXPIRES_AT },
    Date.parse(QUOTED_AT) + secondsIn * 1000,
  );

// motion reads the media query once and caches it for the module's lifetime,
// so this has to be in place before the first render in this file.
function prefersReducedMotion(reduce: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: reduce && query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList,
  );
}

describe('countdown ring under prefers-reduced-motion', () => {
  beforeEach(() => {
    prefersReducedMotion(true);
  });

  it('becomes a plain numeric countdown with no ring to draw', () => {
    const { container } = render(<CountdownRing life={lifeAt(30)} />);

    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByRole('timer')).toHaveAttribute(
      'aria-label',
      '90 seconds left on this quote',
    );
    // The numeral is the whole control now, so it has to carry the figure.
    expect(screen.getByRole('timer')).toHaveTextContent('90s');
  });

  it('still reports expiry, which is the part that gates the button', () => {
    render(<CountdownRing life={lifeAt(200)} />);

    expect(screen.getByRole('timer')).toHaveAttribute(
      'aria-label',
      'Quote expired',
    );
    expect(screen.getByRole('timer')).toHaveTextContent('0s');
  });
});
