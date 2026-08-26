import { AnimatePresence, motion } from 'motion/react';

import { CountdownRing } from '@/components/atoms/countdown-ring';
import { Badge } from '@/components/atoms/ui/badge';
import type { Currency, Quote } from '@/lib/api/types';
import { formatExact, splitAmount } from '@/lib/money-format';
import { durations, easings } from '@/lib/motion';
import type { QuoteLife } from '@/lib/quote-clock';
import { cn } from '@/lib/utils';

export interface QuotePreview {
  amount: string;
  currency: Currency;
}

export interface QuoteCardProps {
  quote: Quote;
  life: QuoteLife;
  // An estimate computed locally from `amount x rate`. Never authoritative.
  preview?: QuotePreview | null;
  sourceAmount?: string;
  spent?: boolean;
}

// The rate, whole. All eight decimals are shown because all eight are what the
// ledger prices with; the trailing ones are set smaller so the figure reads at
// a glance without any digit being hidden.
function Rate({ value }: { value: string }) {
  const { integer, fraction } = splitAmount(value);
  const head = fraction.slice(0, 2);
  const tail = fraction.slice(2);

  return (
    <span className="money-figure font-mono leading-none">
      <span className="text-4xl font-semibold tracking-tight">
        {integer}
        {head ? `.${head}` : ''}
      </span>
      {tail ? (
        <span className="text-xl font-medium text-muted-foreground">
          {tail}
        </span>
      ) : null}
    </span>
  );
}

export function QuoteCard({
  quote,
  life,
  preview,
  sourceAmount,
  spent = false,
}: QuoteCardProps) {
  const dead = life.expired || spent;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      // Desaturating rather than dimming: the card is still legible, it has
      // just stopped being an offer. `filter` is one of the few properties
      // motion still animates under reduced motion, so this degrades to a
      // colour change rather than to nothing.
      animate={{
        opacity: 1,
        y: 0,
        filter: dead ? 'grayscale(1)' : 'grayscale(0)',
      }}
      transition={{ duration: durations.normal, ease: easings.out }}
      className={cn(
        'relative flex flex-col gap-5 overflow-hidden rounded-lg border p-6',
        dead ? 'border-border bg-muted/30' : 'border-money-500/30 bg-money-500/5',
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-mono text-sm font-semibold uppercase tracking-wide">
          {quote.fromCurrency} → {quote.toCurrency}
        </span>
        {spent ? <Badge variant="outline">Spent</Badge> : null}
        <CountdownRing life={life} className="ml-auto" />
      </div>

      <div className="flex flex-col gap-1">
        <Rate value={quote.rate} />
        <span className="text-sm text-muted-foreground">
          1 {quote.fromCurrency} buys {formatExact(quote.rate)}{' '}
          {quote.toCurrency}
        </span>
      </div>

      {preview && sourceAmount ? (
        <div className="flex flex-col gap-1 rounded-md border border-dashed border-border bg-background/60 p-3">
          <span className="text-xs uppercase tracking-wide text-muted-foreground">
            Estimate — not the settled figure
          </span>
          <span className="money-figure text-sm">
            {formatExact(sourceAmount)} {quote.fromCurrency} ≈{' '}
            <strong className="font-semibold">
              {formatExact(preview.amount)} {preview.currency}
            </strong>
          </span>
          <span className="text-xs text-muted-foreground">
            Computed here in integer minor units at this rate. The amount the
            ledger returns on confirm is the one that counts.
          </span>
        </div>
      ) : null}

      <span className="font-mono text-[11px] text-muted-foreground">
        quote {quote.quoteId}
      </span>

      <AnimatePresence>
        {life.expired ? (
          <motion.div
            key="expired-band"
            initial={{ x: '-130%' }}
            animate={{ x: 0 }}
            transition={{ type: 'spring', stiffness: 130, damping: 21 }}
            className="pointer-events-none absolute inset-x-[-15%] top-1/2 flex -translate-y-1/2 -rotate-6 items-center justify-center border-y-2 border-muted-foreground/40 bg-background/85 py-2"
          >
            <span className="text-2xl font-extrabold uppercase tracking-[0.35em] text-muted-foreground">
              Expired
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}
