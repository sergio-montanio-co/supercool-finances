import type * as React from 'react';

import { Input } from '@/components/atoms/ui/input';
import { applyDecimalEdit, normaliseDecimal } from '@/lib/decimal-input';
import { cn } from '@/lib/utils';

export interface DecimalInputProps
  extends Omit<React.ComponentProps<'input'>, 'onChange' | 'value' | 'type'> {
  value: string;
  onValueChange: (value: string) => void;
  // Decimal places the currency has. USD 2, JPY 0.
  scale: number;
}

// Never `type="number"`: that hands back a float, and a float has already lost
// the cent by the time we read it. This is a text field that refuses any edit
// the currency cannot hold, so the string in state is always one the ledger
// would accept.
export function DecimalInput({
  value,
  onValueChange,
  scale,
  onBlur,
  className,
  ...props
}: DecimalInputProps) {
  return (
    <Input
      {...props}
      type="text"
      inputMode={scale === 0 ? 'numeric' : 'decimal'}
      autoComplete="off"
      spellCheck={false}
      value={value}
      onChange={(event) => {
        onValueChange(applyDecimalEdit(event.target.value, value, scale));
      }}
      onBlur={(event) => {
        onValueChange(normaliseDecimal(value, scale));
        onBlur?.(event);
      }}
      className={cn('money-figure h-11 text-right text-base', className)}
    />
  );
}
