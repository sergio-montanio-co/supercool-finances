import type { LucideIcon } from 'lucide-react';
import { NavLink } from 'react-router';

import { cn } from '@/lib/utils';

export interface NavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  // Routes that land with the feature screens. Shown, not linked, until then.
  enabled?: boolean;
}

export function NavItem({ to, label, icon: Icon, enabled = true }: NavItemProps) {
  const shared =
    'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors';

  if (!enabled) {
    return (
      <span
        className={cn(shared, 'cursor-default text-muted-foreground/60')}
        title="Lands with the feature screens"
      >
        <Icon className="size-4" aria-hidden="true" />
        {label}
        <span className="ml-auto text-[10px] uppercase tracking-wide">soon</span>
      </span>
    );
  }

  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          shared,
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive
            ? 'bg-money-500/15 font-medium text-sidebar-foreground'
            : 'text-muted-foreground hover:bg-money-500/10 hover:text-sidebar-foreground',
        )
      }
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </NavLink>
  );
}
