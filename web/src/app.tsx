import { QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router';

import { AuthProvider } from '@/auth/auth-context';
import { TooltipProvider } from '@/components/atoms/ui/tooltip';
import { Toaster } from '@/components/atoms/ui/sonner';
import { toastProblem } from '@/components/molecules/problem-toast';
import { createQueryClient } from '@/lib/query-client';
import { AppRoutes } from '@/routes';

// Providers only. `reducedMotion="user"` is set once here rather than checked
// in each component, so every animation in the app degrades to an instant
// state change for anyone who asked for that.
export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() =>
    createQueryClient({ onError: toastProblem }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MotionConfig reducedMotion="user">
          <TooltipProvider delayDuration={200}>
            {children}
            <Toaster />
          </TooltipProvider>
        </MotionConfig>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProviders>
  );
}
