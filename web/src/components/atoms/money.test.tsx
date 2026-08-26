import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Money } from '@/components/atoms/money';

// The roll-up interpolates in integer minor units. No frame is a float, and
// the figure it lands on is the API's string, character for character.
describe('Money', () => {
  it('settles on the exact string it was given', async () => {
    const { rerender } = render(<Money amount="0.00" currency="USD" />);

    rerender(<Money amount="1234567.89" currency="USD" />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    });

    expect(screen.getByLabelText('1234567.89 USD')).toHaveTextContent(
      '1,234,567.89',
    );
  });

  // A float would round this to 1e15 and paint an extra digit mid-tween.
  it('does not lose precision on a figure a double cannot hold', async () => {
    const { rerender } = render(<Money amount="0.00" />);

    rerender(<Money amount="999999999999999.99" />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    });

    expect(screen.getByLabelText('999999999999999.99')).toHaveTextContent(
      '999,999,999,999,999.99',
    );
  });

  it('renders a whole-unit currency without inventing decimals', () => {
    render(<Money amount="1552" currency="JPY" animateChanges={false} />);
    expect(screen.getByLabelText('1552 JPY')).toHaveTextContent('1,552');
  });
});
