import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { DecimalInput } from './decimal-input';

function Harness({ scale, initial = '' }: { scale: number; initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <DecimalInput
      aria-label="Amount"
      scale={scale}
      value={value}
      onValueChange={setValue}
    />
  );
}

describe('decimal input', () => {
  it('refuses a third decimal place on a two-place currency', async () => {
    render(<Harness scale={2} />);
    const input = screen.getByLabelText('Amount');

    await userEvent.type(input, '12.345');

    // The keystroke is rejected outright rather than truncated, so the digits
    // the user did get in are exactly the ones still on screen.
    expect(input).toHaveValue('12.34');
  });

  it('never becomes a number input', () => {
    render(<Harness scale={2} />);
    const input = screen.getByLabelText('Amount');

    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveAttribute('inputmode', 'decimal');
  });

  it('refuses the decimal point entirely on a zero-place currency', async () => {
    render(<Harness scale={0} />);
    const input = screen.getByLabelText('Amount');

    await userEvent.type(input, '500.');
    expect(input).toHaveValue('500');

    await userEvent.type(input, '25');
    expect(input).toHaveValue('50025');
  });

  it('settles a value left mid-typing when the field is left', async () => {
    render(<Harness scale={2} />);
    const input = screen.getByLabelText('Amount');

    await userEvent.type(input, '10.');
    expect(input).toHaveValue('10.');

    await userEvent.tab();
    // The API's pattern is ^\d{1,15}(\.\d{1,8})?$ — "10." is not on it.
    expect(input).toHaveValue('10');
  });
});
