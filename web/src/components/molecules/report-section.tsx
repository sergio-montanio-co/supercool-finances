import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface ReportSectionProps {
  title: string;
  // What this check actually proves. A number with no claim attached proves
  // nothing, and this report exists to be argued with.
  hint: ReactNode;
  badge?: ReactNode;
  broken?: boolean;
  children: ReactNode;
}

export function ReportSection({
  title,
  hint,
  badge,
  broken = false,
  children,
}: ReportSectionProps) {
  return (
    <section
      className={cn(
        'flex flex-col gap-4 rounded-lg border bg-card p-5',
        broken ? 'border-destructive/40' : 'border-border',
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{hint}</p>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}
