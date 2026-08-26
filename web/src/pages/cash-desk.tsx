import { useAuth } from '@/auth/auth-context';
import { PageHeading } from '@/components/molecules/page-heading';
import { CashDeskForm } from '@/components/organisms/cash-desk-form';

export function CashDeskPage() {
  const { identity } = useAuth();

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Cash desk"
        description="Money entering or leaving the system. One form, one switch: the
        request is the same either way and only the side the ledger posts to
        changes. Every submit carries an idempotency key, so a retry after a
        timeout is answered, not repeated."
      />

      <CashDeskForm accounts={identity?.accounts ?? []} />
    </div>
  );
}
