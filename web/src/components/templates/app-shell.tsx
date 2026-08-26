import { Outlet } from 'react-router';

import { AppHeader } from '@/components/organisms/app-header';
import { AppSidebar } from '@/components/organisms/app-sidebar';
import { RouteTransition } from '@/components/templates/route-transition';

export function AppShell() {
  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader />
        <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6">
          <RouteTransition>
            <Outlet />
          </RouteTransition>
        </main>
      </div>
    </div>
  );
}
