import type { ReactNode } from 'react';

import { Label } from '@/components/atoms/ui/label';
import { NativeSelect } from '@/components/atoms/ui/native-select';
import type { DemoAccount } from '@/lib/directory';

export interface AccountSelectProps {
  id: string;
  label: string;
  accounts: readonly DemoAccount[];
  value: string;
  onChange: (accountId: string) => void;
  hint?: ReactNode;
  error?: string;
  emptyMessage?: string;
  disabled?: boolean;
}

export function AccountSelect({
  id,
  label,
  accounts,
  value,
  onChange,
  hint,
  error,
  emptyMessage = 'No account available.',
  disabled = false,
}: AccountSelectProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const empty = accounts.length === 0;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>

      <NativeSelect
        id={id}
        value={value}
        disabled={disabled || empty}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : hint ? hintId : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {empty ? (
          <option value="">{emptyMessage}</option>
        ) : (
          accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.label} · {account.currency}
            </option>
          ))
        )}
      </NativeSelect>

      {error ? (
        <p id={errorId} role="alert" className="text-sm text-break">
          {error}
        </p>
      ) : hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
