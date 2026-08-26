import {
  ArrowLeftRight,
  BadgeCheck,
  Banknote,
  Landmark,
  Repeat,
  Wallet,
} from 'lucide-react';

import { NavItem, type NavItemProps } from '@/components/molecules/nav-item';

const NAV: readonly NavItemProps[] = [
  { to: '/', label: 'Overview', icon: Landmark },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/cash-desk', label: 'Cash desk', icon: Banknote },
  { to: '/transfer', label: 'Transfer', icon: ArrowLeftRight },
  { to: '/exchange', label: 'Exchange', icon: Repeat },
  { to: '/integrity', label: 'Integrity', icon: BadgeCheck },
];

export function AppSidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
      <div className="flex h-16 items-center gap-2 px-5">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-sm font-bold text-primary-foreground">
          $
        </span>
        <span className="font-semibold tracking-tight text-sidebar-foreground">
          Supercool
        </span>
      </div>

      <nav className="flex flex-col gap-1 px-3 py-2" aria-label="Main">
        {NAV.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}
      </nav>

      <p className="mt-auto px-5 py-4 text-xs text-muted-foreground">
        Double-entry ledger. Every figure on screen comes from the API exactly
        as it was returned.
      </p>
    </aside>
  );
}
