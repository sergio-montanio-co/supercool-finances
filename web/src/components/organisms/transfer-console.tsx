import { ArrowDown } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/atoms/ui/button';
import { Input } from '@/components/atoms/ui/input';
import { Label } from '@/components/atoms/ui/label';
import { AccountSelect } from '@/components/molecules/account-select';
import { AmountChip } from '@/components/molecules/amount-chip';
import { AmountField } from '@/components/molecules/amount-field';
import { TransferLeg } from '@/components/molecules/transfer-leg';
import { TransferReceipt } from '@/components/molecules/transfer-receipt';
import { IdempotencyDemo } from '@/components/organisms/idempotency-demo';
import { useBalance } from '@/features/accounts/queries';
import { useTransfer } from '@/features/transfers/mutations';
import { useIdempotencyKey } from '@/lib/api/idempotency';
import type { Balances, Currency, TransferInput, TransferResult } from '@/lib/api/types';
import { decimalPlacesOf } from '@/lib/currency';
import {
  clampToScale,
  isPositiveDecimal,
  normaliseDecimal,
} from '@/lib/decimal-input';
import { sameCurrencyDestinations, type DemoAccount } from '@/lib/directory';
import {
  availableFromRefusal,
  isInsufficientFunds,
} from '@/lib/insufficient-funds';
import { formatExact } from '@/lib/money-format';
import { applyProblemToForm } from '@/lib/problem-form';

interface TransferValues {
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  reference: string;
}

const CHIP_ID = 'transfer-amount-chip';

// The layout animation carries the chip between two cards; this is how long we
// wait for it before landing the balances anyway. Layout animations do not run
// under `prefers-reduced-motion`, so the completion callback may never arrive,
// and the balances must not be held hostage to an animation that was
// deliberately turned off.
const LANDING_FALLBACK_MS = 900;

export function TransferConsole({
  accounts,
}: {
  accounts: readonly DemoAccount[];
}) {
  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<TransferValues>({
    defaultValues: {
      fromAccountId: accounts[0]?.id ?? '',
      toAccountId: '',
      amount: '',
      reference: '',
    },
  });

  const fromAccountId = watch('fromAccountId');
  const toAccountId = watch('toAccountId');
  const amount = watch('amount');
  const reference = watch('reference');

  const from = accounts.find((account) => account.id === fromAccountId);
  const currency: Currency = from?.currency ?? 'USD';
  const scale = decimalPlacesOf(currency);

  const destinations = sameCurrencyDestinations(fromAccountId, currency);
  const to =
    destinations.find((account) => account.id === toAccountId) ??
    destinations[0];

  const settled = normaliseDecimal(amount, scale);
  const hasAmount = isPositiveDecimal(settled);

  // A destination is usually somebody else's account, and the ownership guard
  // refuses another customer's balance to this token — correctly, since being
  // allowed to send money to an account is not being allowed to read it. So
  // the balance is only asked for when the destination is the caller's own.
  const ownsDestination =
    to !== undefined && accounts.some((account) => account.id === to.id);

  const transfer = useTransfer();
  const fromBalance = useBalance(from?.id ?? '', from !== undefined);
  const toBalance = useBalance(to?.id ?? '', ownsDestination);

  const [result, setResult] = useState<TransferResult | null>(null);
  const [arrived, setArrived] = useState(false);
  // Balances frozen at their pre-transfer values for the length of the flight.
  // Without this the cards would update the instant the response landed, which
  // is a beat before the amount visibly arrives — the number would change
  // before the money got there.
  const [held, setHeld] = useState<Balances | null>(null);

  const { key, reset: mintNewKey } = useIdempotencyKey({
    fromAccountId,
    toAccountId: to?.id,
    amount: settled,
    currency,
    reference: reference.trim() || undefined,
  });

  // Changing the source can strand a destination that no longer shares its
  // currency, and switching to a currency with fewer places can leave an
  // amount the ledger would refuse — USD 10.55 becomes JPY 10, never JPY 11.
  useEffect(() => {
    if (to && to.id !== toAccountId) setValue('toAccountId', to.id);
  }, [setValue, to, toAccountId]);

  useEffect(() => {
    const clamped = clampToScale(amount, scale);
    if (clamped !== amount) setValue('amount', clamped);
  }, [amount, scale, setValue]);

  // Editing the draft makes the last receipt describe a different transfer, so
  // it goes, and the chip flies home. The demo below moves money too, and calls
  // this for the same reason: a receipt that outlives its balances is a lie.
  const clearReceipt = useCallback(() => {
    setResult(null);
    setArrived(false);
    setHeld(null);
  }, []);

  useEffect(() => {
    clearReceipt();
  }, [clearReceipt, fromAccountId, toAccountId, amount]);

  const land = useCallback(() => {
    setArrived(true);
  }, []);

  useEffect(() => {
    if (!result || arrived) return;
    const timer = setTimeout(land, LANDING_FALLBACK_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [arrived, land, result]);

  const draft: TransferInput | null =
    from && to && hasAmount
      ? {
          fromAccountId: from.id,
          toAccountId: to.id,
          amount: { amount: settled, currency },
          reference: reference.trim() || undefined,
        }
      : null;

  const onSubmit = handleSubmit(() => {
    if (!draft || !from || !to) {
      setError('amount', {
        type: 'validate',
        message: 'Enter an amount above zero.',
      });
      return;
    }

    setResult(null);
    setArrived(false);
    // Only what is actually known. A destination we cannot read has no
    // pre-transfer figure, and inventing a zero would be inventing money.
    setHeld({
      ...(fromBalance.data ? { [from.id]: fromBalance.data.balance } : {}),
      ...(toBalance.data ? { [to.id]: toBalance.data.balance } : {}),
    });

    transfer.mutate(
      { ...draft, idempotencyKey: key },
      {
        onSuccess: (posted) => {
          setResult(posted);
          // This submit is spent. The amount stays in the field on purpose:
          // the idempotency demo below runs this same request.
          mintNewKey();
        },
        onError: (error) => {
          setHeld(null);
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
        This identity owns no accounts, so there is nothing to send.
      </p>
    );
  }

  // One element, rendered into whichever leg currently holds the money. The
  // shared `layoutId` is what turns the swap into a journey.
  const chip = hasAmount ? (
    <AmountChip
      layoutId={CHIP_ID}
      amount={settled}
      currency={currency}
      tone={result ? 'settled' : 'draft'}
      onLanded={result ? land : undefined}
    />
  ) : null;

  const shown = (accountId: string, live: string | undefined) => {
    if (result && arrived) return result.balances[accountId] ?? live;
    return held?.[accountId] ?? live;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <form
          onSubmit={(event) => {
            void onSubmit(event);
          }}
          className="flex flex-col gap-6 rounded-lg border border-border bg-card p-6"
        >
          <AccountSelect
            id="transfer-from"
            label="From"
            accounts={accounts}
            value={fromAccountId}
            onChange={(id) => {
              setValue('fromAccountId', id);
            }}
            hint="Your accounts. The ownership guard compares the token subject to the account owner."
            disabled={transfer.isPending}
          />

          <AccountSelect
            id="transfer-to"
            label="To"
            accounts={destinations}
            value={to?.id ?? ''}
            onChange={(id) => {
              setValue('toAccountId', id);
            }}
            hint={`Accounts holding ${currency}. A plain transfer moves one currency; crossing one is what /exchange is for.`}
            emptyMessage={`No other account holds ${currency}.`}
            disabled={transfer.isPending}
          />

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
                id="transfer-amount"
                currency={currency}
                scale={scale}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                error={errors.amount?.message}
                disabled={transfer.isPending}
              />
            )}
          />

          <div className="flex flex-col gap-2">
            <Label htmlFor="transfer-reference">Reference</Label>
            <Input
              id="transfer-reference"
              placeholder="invoice-42"
              autoComplete="off"
              disabled={transfer.isPending}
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
            className="h-11"
            disabled={transfer.isPending || to === undefined}
          >
            {transfer.isPending ? 'Sending…' : 'Send transfer'}
          </Button>
        </form>

        <div className="flex flex-col gap-4">
          {from && to ? (
            <>
              <TransferLeg
                role="From"
                account={from}
                balance={shown(from.id, fromBalance.data?.balance)}
                isPending={fromBalance.isPending}
                chip={result ? null : chip}
              />

              <ArrowDown
                className="mx-auto size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />

              <TransferLeg
                role="To"
                account={to}
                balance={shown(to.id, toBalance.data?.balance)}
                isPending={ownsDestination && toBalance.isPending}
                active={arrived}
                chip={result ? chip : null}
              />
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
              Pick a source and a destination to see both sides of the entry.
            </div>
          )}

          {result && from && to ? (
            <TransferReceipt result={result} from={from} to={to} owned={accounts} />
          ) : null}
        </div>
      </div>

      <IdempotencyDemo
        input={draft}
        scale={scale}
        disabled={transfer.isPending}
        onPosted={clearReceipt}
      />
    </div>
  );
}
