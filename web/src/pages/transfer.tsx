import { useAuth } from '@/auth/auth-context';
import { PageHeading } from '@/components/molecules/page-heading';
import { TransferConsole } from '@/components/organisms/transfer-console';

export function TransferPage() {
  const { identity } = useAuth();

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Transfer"
        description="Value moving between two accounts in the same currency: one entry,
        two postings, one debited and one credited by the same amount. The
        balances below only change once the money visibly arrives, because
        that is the order the entry happens in."
      />

      <TransferConsole accounts={identity?.accounts ?? []} />
    </div>
  );
}
