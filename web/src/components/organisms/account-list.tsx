import { motion } from 'motion/react';

import { AccountId } from '@/components/atoms/account-id';
import { Badge } from '@/components/atoms/ui/badge';
import { AccountCard } from '@/components/molecules/account-card';
import { SYSTEM_ACCOUNTS, type DemoAccount } from '@/lib/directory';
import { listItem, stagger } from '@/lib/motion';

export function OwnedAccounts({
  accounts,
}: {
  accounts: readonly DemoAccount[];
}) {
  const ownedIds = new Set(accounts.map((account) => account.id));

  return (
    <motion.div
      variants={stagger}
      initial="initial"
      animate="animate"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {accounts.map((account) => (
        <motion.div key={account.id} variants={listItem}>
          <AccountCard account={account} ownedIds={ownedIds} />
        </motion.div>
      ))}
    </motion.div>
  );
}

// Shown, but never as "yours". The ownership guard compares the token subject
// to the account owner and these have none, so a customer token is refused
// their balances — which is why this section carries ids and not figures.
export function SystemAccounts() {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-semibold">The bank&rsquo;s own side</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Double-entry means every movement lands on two accounts. When money
          enters or leaves, these are the other side of it — settlement for
          cash, FX clearing for an exchange. They belong to the bank, not to
          you, and the API refuses your token their balances.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {SYSTEM_ACCOUNTS.map((account) => (
          <div
            key={account.id}
            className="flex items-center gap-3 rounded-md border border-dashed border-border bg-muted/30 px-3 py-2"
          >
            <Badge variant="outline" className="opacity-70">
              {account.currency}
            </Badge>
            <span className="truncate text-sm text-muted-foreground">
              {account.label}
            </span>
            <AccountId id={account.id} className="ml-auto" showCopy={false} />
          </div>
        ))}
      </div>
    </section>
  );
}
