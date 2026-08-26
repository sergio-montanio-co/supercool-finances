import { useAuth } from '@/auth/auth-context';
import { PageHeading } from '@/components/molecules/page-heading';
import {
  OwnedAccounts,
  SystemAccounts,
} from '@/components/organisms/account-list';

export function AccountsPage() {
  const { identity } = useAuth();
  const accounts = identity?.accounts ?? [];

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="Accounts"
        description={
          <>
            Everything {identity?.name ?? 'this identity'} can move money from.
            Balances come straight from the ledger as decimal strings — nothing
            here rounds them or turns them into a number.
          </>
        }
      />

      <OwnedAccounts accounts={accounts} />
      <SystemAccounts />
    </div>
  );
}
