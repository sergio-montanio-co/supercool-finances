import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { AccountId } from '@/components/atoms/account-id';
import { Badge } from '@/components/atoms/ui/badge';
import { Button } from '@/components/atoms/ui/button';
import { Input } from '@/components/atoms/ui/input';
import { Label } from '@/components/atoms/ui/label';
import { AmountField } from '@/components/molecules/amount-field';
import {
  DirectionToggle,
  type MovementDirection,
} from '@/components/molecules/direction-toggle';
import { MovementReceipt } from '@/components/molecules/movement-receipt';
import { useDeposit, useWithdraw } from '@/features/accounts/mutations';
import { useIdempotencyKey } from '@/lib/api/idempotency';
import type { CashMovementResult, Currency } from '@/lib/api/types';
import { decimalPlacesOf } from '@/lib/currency';
import {
  clampToScale,
  isPositiveDecimal,
  normaliseDecimal,
} from '@/lib/decimal-input';
import type { DemoAccount } from '@/lib/directory';
import {
  availableFromRefusal,
  isInsufficientFunds,
} from '@/lib/insufficient-funds';
import { formatExact } from '@/lib/money-format';
import { durations, easings } from '@/lib/motion';
import { applyProblemToForm } from '@/lib/problem-form';
import { cn } from '@/lib/utils';

interface CashDeskValues {
  accountId: string;
  amount: string;
  reference: string;
}

export interface CashDeskFormProps {
  accounts: readonly DemoAccount[];
}

interface PostedMovement {
  posted: CashMovementResult;
  accountId: string;
  currency: Currency;
}

export function CashDeskForm({ accounts }: CashDeskFormProps) {
  const [direction, setDirection] = useState<MovementDirection>('DEPOSIT');
  // The receipt carries the account and currency it was posted under, so a
  // later change to the form cannot re-label a figure that already settled.
  const [result, setResult] = useState<PostedMovement | null>(null);

  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    resetField,
    watch,
    formState: { errors },
  } = useForm<CashDeskValues>({
    defaultValues: {
      accountId: accounts[0]?.id ?? '',
      amount: '',
      reference: '',
    },
  });

  const accountId = watch('accountId');
  const amount = watch('amount');
  const reference = watch('reference');

  const account = accounts.find((candidate) => candidate.id === accountId);
  const currency: Currency = account?.currency ?? 'USD';
  const scale = decimalPlacesOf(currency);

  const deposit = useDeposit();
  const withdraw = useWithdraw();
  const isDeposit = direction === 'DEPOSIT';
  const mutation = isDeposit ? deposit : withdraw;

  // The idempotency key is minted from the whole request, direction included:
  // a deposit and a withdrawal of the same amount are not the same submit.
  const settled = normaliseDecimal(amount, scale);
  const { key, reset: mintNewKey } = useIdempotencyKey({
    direction,
    accountId,
    amount: settled,
    currency,
    reference: reference.trim() || undefined,
  });

  // Switching to a currency with fewer places must not leave a value the
  // ledger would refuse — USD 10.55 becomes JPY 10, never JPY 11.
  useEffect(() => {
    const clamped = clampToScale(amount, scale);
    if (clamped !== amount) setValue('amount', clamped);
  }, [amount, scale, setValue]);

  const onSubmit = handleSubmit((values) => {
    const exact = normaliseDecimal(values.amount, scale);
    if (!isPositiveDecimal(exact)) {
      setError('amount', {
        type: 'validate',
        message: 'Enter an amount above zero.',
      });
      return;
    }

    setResult(null);
    mutation.mutate(
      {
        accountId: values.accountId,
        amount: { amount: exact, currency },
        reference: values.reference.trim() || undefined,
        idempotencyKey: key,
      },
      {
        onSuccess: (posted) => {
          // Snapshot the account with the receipt. Selecting another account
          // afterwards must not re-label a figure that was already posted.
          setResult({ posted, accountId: values.accountId, currency });
          resetField('amount');
          resetField('reference');
          // This one is spent; the next submit is a different movement.
          mintNewKey();
        },
        onError: (error) => {
          if (isInsufficientFunds(error)) {
            const available = availableFromRefusal(error);
            setError('amount', {
              type: 'server',
              message: available
                ? `Not enough funds — ${formatExact(available)} ${currency} available.`
                : 'Not enough funds in this account.',
            });
            return;
          }
          applyProblemToForm(error, setError, ['amount', 'reference']);
        },
      },
    );
  });

  if (accounts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This identity owns no accounts, so there is nothing to move.
      </p>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form
        onSubmit={(event) => {
          void onSubmit(event);
        }}
        className="relative flex flex-col gap-6 overflow-hidden rounded-lg border border-border bg-card p-6"
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-y-0 left-0 w-1 transition-colors duration-300',
            isDeposit ? 'bg-money-500' : 'bg-foreground/40',
          )}
        />

        <div className="flex flex-col gap-4">
          <DirectionToggle
            value={direction}
            onChange={setDirection}
            disabled={mutation.isPending}
          />

          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={direction}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: durations.fast, ease: easings.out }}
              className="text-sm text-muted-foreground"
            >
              {isDeposit
                ? 'Money entering the system: the settlement account is debited and this account is credited.'
                : 'The mirror of a deposit: this account is debited and settlement is credited. Refused rather than taken negative.'}
            </motion.p>
          </AnimatePresence>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Account</legend>
          {accounts.map((candidate) => {
            const selected = candidate.id === accountId;
            return (
              <label
                key={candidate.id}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 transition-colors',
                  selected
                    ? 'border-money-500/60 bg-money-500/10'
                    : 'border-border hover:bg-accent',
                )}
              >
                <input
                  type="radio"
                  value={candidate.id}
                  {...register('accountId')}
                  className="sr-only"
                />
                <Badge variant="outline">{candidate.currency}</Badge>
                <span className="truncate text-sm">{candidate.label}</span>
                <AccountId
                  id={candidate.id}
                  className="ml-auto"
                  showCopy={false}
                  head={12}
                  tail={6}
                />
              </label>
            );
          })}
        </fieldset>

        <Controller
          control={control}
          name="amount"
          rules={{
            validate: (value: string) =>
              isPositiveDecimal(normaliseDecimal(value, scale)) ||
              'Enter an amount above zero.',
          }}
          render={({ field }) => (
            <AmountField
              id="cash-desk-amount"
              currency={currency}
              scale={scale}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.amount?.message}
              disabled={mutation.isPending}
            />
          )}
        />

        <div className="flex flex-col gap-2">
          <Label htmlFor="cash-desk-reference">Reference</Label>
          <Input
            id="cash-desk-reference"
            placeholder="invoice-42"
            autoComplete="off"
            disabled={mutation.isPending}
            aria-invalid={errors.reference ? true : undefined}
            {...register('reference', { maxLength: 200 })}
          />
          {errors.reference ? (
            <p role="alert" className="text-sm text-break">
              {errors.reference.message ?? 'Reference is too long.'}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Optional. Carried onto the entry exactly as typed.
            </p>
          )}
        </div>

        {errors.root ? (
          <p role="alert" className="text-sm text-break">
            {errors.root.message}
          </p>
        ) : null}

        <Button
          type="submit"
          disabled={mutation.isPending}
          className={cn(
            'h-11 transition-colors duration-300',
            !isDeposit && 'bg-foreground text-background hover:bg-foreground/85',
          )}
        >
          {mutation.isPending
            ? 'Posting…'
            : isDeposit
              ? 'Post deposit'
              : 'Post withdrawal'}
        </Button>
      </form>

      <div className="flex flex-col gap-4">
        <AnimatePresence mode="wait">
          {result ? (
            <MovementReceipt
              key={result.posted.entryId}
              result={result.posted}
              accountId={result.accountId}
              currency={result.currency}
            />
          ) : null}
        </AnimatePresence>

        {result ? null : (
          <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Nothing posted yet</p>
            <p className="mt-2">
              The receipt lands here: the entry id the ledger wrote, the balance
              it left behind, and whether the ledger recognised the submit as
              one it had already answered.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
