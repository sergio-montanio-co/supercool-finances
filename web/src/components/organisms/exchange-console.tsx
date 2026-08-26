import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { Button } from '@/components/atoms/ui/button';
import { Input } from '@/components/atoms/ui/input';
import { Label } from '@/components/atoms/ui/label';
import { AccountSelect } from '@/components/molecules/account-select';
import { AmountField } from '@/components/molecules/amount-field';
import { CurrencySelect } from '@/components/molecules/currency-select';
import { FxReceipt } from '@/components/molecules/fx-receipt';
import { QuoteCard } from '@/components/molecules/quote-card';
import { RefusalCard } from '@/components/molecules/refusal-card';
import { useQuoteReuse } from '@/features/transfers/quote-reuse';
import { useFxTransfer } from '@/features/transfers/mutations';
import { useRequestQuote } from '@/features/quotes/mutations';
import { useIdempotencyKey } from '@/lib/api/idempotency';
import { uuidv4 } from '@/lib/api/uuid';
import type {
  Currency,
  FxTransferInput,
  FxTransferResult,
  Quote,
} from '@/lib/api/types';
import { decimalPlacesOf } from '@/lib/currency';
import {
  clampToScale,
  isPositiveDecimal,
  normaliseDecimal,
} from '@/lib/decimal-input';
import type { DemoAccount } from '@/lib/directory';
import { previewConversion } from '@/lib/fx-preview';
import {
  availableFromRefusal,
  isInsufficientFunds,
} from '@/lib/insufficient-funds';
import { formatExact } from '@/lib/money-format';
import { applyProblemToForm } from '@/lib/problem-form';
import { useQuoteLife } from '@/lib/use-quote-life';

interface ExchangeValues {
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  reference: string;
}

function currenciesOf(accounts: readonly DemoAccount[]): Currency[] {
  return [...new Set(accounts.map((account) => account.currency))];
}

interface SettledFx {
  result: FxTransferResult;
  // The figure the screen promised, not one recomputed later.
  estimate: string | null;
  input: FxTransferInput;
}

export function ExchangeConsole({
  accounts,
}: {
  accounts: readonly DemoAccount[];
}) {
  const held = currenciesOf(accounts);

  const [fromCurrency, setFromCurrency] = useState<Currency>(held[0] ?? 'USD');
  const [preferredTo, setPreferredTo] = useState<Currency | null>(null);

  // A pair cannot be a currency with itself — the ledger refuses that quote
  // outright. Resolving the target here rather than syncing it in an effect
  // means the two selects can never disagree, not even for one render.
  const targetCurrencies = held.filter((currency) => currency !== fromCurrency);
  const toCurrency: Currency =
    preferredTo && targetCurrencies.includes(preferredTo)
      ? preferredTo
      : (targetCurrencies[0] ?? fromCurrency);

  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ExchangeValues>({
    defaultValues: {
      fromAccountId: '',
      toAccountId: '',
      amount: '',
      reference: '',
    },
  });

  const fromAccountId = watch('fromAccountId');
  const toAccountId = watch('toAccountId');
  const amount = watch('amount');
  const reference = watch('reference');
  const scale = decimalPlacesOf(fromCurrency);
  const settled = normaliseDecimal(amount, scale);
  const hasAmount = isPositiveDecimal(settled);

  const sources = accounts.filter(
    (account) => account.currency === fromCurrency,
  );
  const targets = accounts.filter((account) => account.currency === toCurrency);
  const from =
    sources.find((account) => account.id === fromAccountId) ?? sources[0];
  const to = targets.find((account) => account.id === toAccountId) ?? targets[0];

  const [quote, setQuote] = useState<Quote | null>(null);
  // Held with the estimate and the payload it settled against. Recomputing
  // either from the live form would let a later keystroke invent a drift the
  // ledger never had.
  const [confirmed, setConfirmed] = useState<SettledFx | null>(null);

  const requestQuote = useRequestQuote();
  const fxTransfer = useFxTransfer();
  const reuse = useQuoteReuse();

  // Stable across renders, so it can be a dependency without retriggering.
  const resetReuse = reuse.reset;

  const life = useQuoteLife(quote);
  // Only a live quote has a price to preview against. A dead one has a number
  // printed on it and nothing behind the number.
  const estimate =
    quote && hasAmount && !life.expired && !confirmed
      ? previewConversion(settled, quote.rate, fromCurrency, toCurrency)
      : null;

  const input: FxTransferInput | null =
    from && to && quote && hasAmount
      ? {
          fromAccountId: from.id,
          toAccountId: to.id,
          fromAmount: { amount: settled, currency: fromCurrency },
          quoteId: quote.quoteId,
          toCurrency,
          reference: reference.trim() || undefined,
        }
      : null;

  const { key, reset: mintNewKey } = useIdempotencyKey(input);

  // A quote prices a pair. Change the pair and the one on screen is an offer
  // on something else, so it goes rather than sitting there looking current.
  useEffect(() => {
    setQuote(null);
    setConfirmed(null);
    resetReuse();
  }, [fromCurrency, resetReuse, toCurrency]);

  // Changing the currency strands whichever account no longer holds it.
  useEffect(() => {
    if (from && from.id !== fromAccountId) setValue('fromAccountId', from.id);
    if (to && to.id !== toAccountId) setValue('toAccountId', to.id);
  }, [from, fromAccountId, setValue, to, toAccountId]);

  useEffect(() => {
    const clamped = clampToScale(amount, scale);
    if (clamped !== amount) setValue('amount', clamped);
  }, [amount, scale, setValue]);

  const onConfirm = handleSubmit(() => {
    if (!input) return;
    // Captured at submit time: what the screen showed is what the receipt is
    // judged against, however the form is edited while the request is away.
    const sent = input;
    const shownEstimate = estimate;

    fxTransfer.mutate(
      { ...sent, idempotencyKey: key },
      {
        onSuccess: (result) => {
          setConfirmed({ result, estimate: shownEstimate, input: sent });
          mintNewKey();
        },
        onError: (error) => {
          if (isInsufficientFunds(error)) {
            const available = availableFromRefusal(error);
            setError('amount', {
              type: 'server',
              message: available
                ? `Not enough funds — ${formatExact(available)} ${fromCurrency} available.`
                : 'Not enough funds in this account.',
            });
            return;
          }
          applyProblemToForm(error, setError, ['amount', 'reference']);
        },
      },
    );
  });

  const onReuse = (): void => {
    // The payload that spent the quote, not whatever the form says now.
    const spent = confirmed?.input ?? input;
    if (!spent) return;
    // A fresh key: this must reach the ledger as a new request so the spent
    // quote is what refuses it, not the idempotency record.
    reuse.mutate({ input: spent, idempotencyKey: uuidv4() });
  };

  if (held.length < 2) {
    return (
      <p className="max-w-2xl text-sm text-muted-foreground">
        An exchange moves value between two accounts that both belong to you, so
        it needs an identity holding two currencies. This one holds{' '}
        {held.join(' and ') || 'nothing'}. Sign in as Sergio, who holds USD and
        MXN.
      </p>
    );
  }

  const busy = fxTransfer.isPending || reuse.isPending;
  const canConfirm =
    input !== null && !life.expired && !confirmed && !busy;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <form
        onSubmit={(event) => {
          void onConfirm(event);
        }}
        className="flex flex-col gap-6 rounded-lg border border-border bg-card p-6"
      >
        <div className="grid grid-cols-2 gap-4">
          <CurrencySelect
            id="exchange-from-currency"
            label="From"
            currencies={held}
            value={fromCurrency}
            onChange={setFromCurrency}
            disabled={busy}
          />
          <CurrencySelect
            id="exchange-to-currency"
            label="To"
            currencies={targetCurrencies}
            value={toCurrency}
            onChange={setPreferredTo}
            // Holding exactly two currencies makes the target follow from the
            // source; the control still shows the pair.
            disabled={busy || targetCurrencies.length < 2}
          />
        </div>

        <AccountSelect
          id="exchange-from-account"
          label="Debit"
          accounts={sources}
          value={from?.id ?? ''}
          onChange={(id) => {
            setValue('fromAccountId', id);
          }}
          disabled={busy}
        />

        <AccountSelect
          id="exchange-to-account"
          label="Credit"
          accounts={targets}
          value={to?.id ?? ''}
          onChange={(id) => {
            setValue('toAccountId', id);
          }}
          hint="Both sides must be yours — the ledger checks the token subject against each account's owner."
          disabled={busy}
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
              id="exchange-amount"
              currency={fromCurrency}
              scale={scale}
              value={field.value}
              onValueChange={field.onChange}
              onBlur={field.onBlur}
              error={errors.amount?.message}
              disabled={busy}
            />
          )}
        />

        <div className="flex flex-col gap-2">
          <Label htmlFor="exchange-reference">Reference</Label>
          <Input
            id="exchange-reference"
            placeholder="rent-august"
            autoComplete="off"
            disabled={busy}
            {...register('reference', { maxLength: 200 })}
          />
        </div>

        {errors.root ? (
          <p role="alert" className="text-sm text-break">
            {errors.root.message}
          </p>
        ) : null}

        <div className="flex flex-col gap-3">
          <Button
            type="button"
            variant={quote && !life.expired ? 'outline' : 'default'}
            className="h-11"
            disabled={requestQuote.isPending || busy}
            onClick={() => {
              setConfirmed(null);
              resetReuse();
              requestQuote.mutate(
                { fromCurrency, toCurrency },
                { onSuccess: setQuote },
              );
            }}
          >
            {requestQuote.isPending
              ? 'Pricing…'
              : quote
                ? 'Get a new rate'
                : 'Get a rate'}
          </Button>

          <Button type="submit" className="h-11" disabled={!canConfirm}>
            {fxTransfer.isPending
              ? 'Exchanging…'
              : life.expired && quote
                ? 'Rate expired'
                : 'Confirm at this rate'}
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-4">
        {quote ? (
          <QuoteCard
            quote={quote}
            life={life}
            preview={
              estimate ? { amount: estimate, currency: toCurrency } : null
            }
            sourceAmount={hasAmount ? settled : undefined}
            spent={confirmed !== null}
          />
        ) : (
          <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">No live rate</p>
            <p className="mt-2">
              A quote is a promise with a deadline on it. Ask for one and the
              ring shows how much of that promise is left; confirm before it
              runs out and the ledger prices the entry at exactly this rate.
            </p>
          </div>
        )}

        {quote && life.expired && !confirmed ? (
          <p className="rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            This quote is past its <code className="font-mono text-xs">expiresAt</code>.
            Confirming is disabled here, and the ledger would refuse it anyway
            with 409 QUOTE_EXPIRED. Ask for a new rate.
          </p>
        ) : null}

        {confirmed ? (
          <FxReceipt result={confirmed.result} estimate={confirmed.estimate} />
        ) : null}

        {confirmed ? (
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-semibold">
                A price is honoured once
              </span>
              <p className="text-sm text-muted-foreground">
                The quote above is spent. Posting it again is not a retry — a
                retry carries the same idempotency key and gets the same entry
                back. This is a second transfer asking for a price that has
                already been given away.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              className="self-start"
              disabled={busy}
              onClick={onReuse}
            >
              {reuse.isPending ? 'Sending…' : 'Use the spent quote again'}
            </Button>

            {reuse.data?.outcome === 'refused' ? (
              <RefusalCard
                problem={reuse.data.problem}
                note="Refused, and nothing moved. The balances above are unchanged."
              />
            ) : null}

            {reuse.data?.outcome === 'answered' ? (
              <p role="alert" className="text-sm text-break">
                The ledger honoured a spent quote and posted entry{' '}
                {reuse.data.result.entryId}. That is the bug this control exists
                to rule out.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
