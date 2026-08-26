import { useAuth } from '@/auth/auth-context';
import { PageHeading } from '@/components/molecules/page-heading';
import { ExchangeConsole } from '@/components/organisms/exchange-console';

export function ExchangePage() {
  const { identity } = useAuth();

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Exchange"
        description="Crossing a currency takes a price, and a price has a deadline. The
        ledger issues a quote, holds it for a fixed window, and prices the
        entry at exactly that rate when the quote is spent — once, and only
        once."
      />

      <ExchangeConsole accounts={identity?.accounts ?? []} />
    </div>
  );
}
