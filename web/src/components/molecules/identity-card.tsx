import { motion } from 'motion/react';
import { ArrowRight, Loader2 } from 'lucide-react';

import { AccountId } from '@/components/atoms/account-id';
import { Badge } from '@/components/atoms/ui/badge';
import { Card } from '@/components/atoms/ui/card';
import type { DemoIdentity } from '@/lib/directory';
import { springs } from '@/lib/motion';
import { cn } from '@/lib/utils';

export interface IdentityCardProps {
  identity: DemoIdentity;
  onSelect: (subject: string) => void;
  pending?: boolean;
  disabled?: boolean;
}

export function IdentityCard({
  identity,
  onSelect,
  pending = false,
  disabled = false,
}: IdentityCardProps) {
  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={() => {
        onSelect(identity.subject);
      }}
      whileHover={disabled ? undefined : { y: -4 }}
      whileTap={disabled ? undefined : { scale: 0.99 }}
      transition={springs.gentle}
      className={cn(
        'text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg',
        disabled && 'cursor-not-allowed opacity-60',
      )}
      aria-label={`Sign in as ${identity.name}`}
    >
      <Card className="flex h-full flex-col gap-4 p-6 transition-colors hover:border-money-500">
        <div className="flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-full bg-secondary text-lg font-semibold text-secondary-foreground">
            {identity.initials}
          </span>
          <div className="min-w-0">
            <p className="text-lg font-semibold">{identity.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {identity.subject}
            </p>
          </div>
          <span className="ml-auto text-muted-foreground">
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight className="size-4" aria-hidden="true" />
            )}
          </span>
        </div>

        <p className="text-sm text-muted-foreground">{identity.role}</p>

        <div className="mt-auto flex flex-col gap-2">
          {identity.accounts.map((account) => (
            <div key={account.id} className="flex items-center gap-2">
              <Badge variant="outline">{account.currency}</Badge>
              <AccountId id={account.id} showCopy={false} />
            </div>
          ))}
        </div>
      </Card>
    </motion.button>
  );
}
