import { DecimalInput } from '@/components/atoms/decimal-input';
import { Label } from '@/components/atoms/ui/label';
import type { Currency } from '@/lib/api/types';
import { cn } from '@/lib/utils';

export interface AmountFieldProps {
  id: string;
  currency: Currency;
  scale: number;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  disabled?: boolean;
}

export function AmountField({
  id,
  currency,
  scale,
  value,
  onValueChange,
  onBlur,
  error,
  disabled,
}: AmountFieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id}>Amount</Label>
        <span id={hintId} className="text-xs text-muted-foreground">
          {scale === 0
            ? `${currency} has no minor unit`
            : `${currency} · ${String(scale)} decimal places`}
        </span>
      </div>

      <div className="relative">
        <DecimalInput
          id={id}
          scale={scale}
          value={value}
          onValueChange={onValueChange}
          onBlur={onBlur}
          disabled={disabled}
          placeholder={scale === 0 ? '0' : `0.${'0'.repeat(scale)}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hintId}
          className={cn('pr-16', error && 'border-destructive')}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm font-semibold uppercase tracking-wide text-muted-foreground"
        >
          {currency}
        </span>
      </div>

      {error ? (
        <p id={errorId} role="alert" className="text-sm text-break">
          {error}
        </p>
      ) : null}
    </div>
  );
}
