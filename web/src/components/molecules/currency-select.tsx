import type { ReactNode } from 'react';

import { Label } from '@/components/atoms/ui/label';
import { NativeSelect } from '@/components/atoms/ui/native-select';
import type { Currency } from '@/lib/api/types';

export interface CurrencySelectProps {
  id: string;
  label: string;
  currencies: readonly Currency[];
  value: Currency;
  onChange: (currency: Currency) => void;
  hint?: ReactNode;
  disabled?: boolean;
}

export function CurrencySelect({
  id,
  label,
  currencies,
  value,
  onChange,
  hint,
  disabled = false,
}: CurrencySelectProps) {
  const hintId = `${id}-hint`;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>

      <NativeSelect
        id={id}
        value={value}
        disabled={disabled || currencies.length === 0}
        aria-describedby={hint ? hintId : undefined}
        onChange={(event) => {
          // The options are built from `currencies`, so the value is one of
          // them; the cast is narrowing a DOM string, not trusting input.
          onChange(event.target.value as Currency);
        }}
      >
        {currencies.map((currency) => (
          <option key={currency} value={currency}>
            {currency}
          </option>
        ))}
      </NativeSelect>

      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
