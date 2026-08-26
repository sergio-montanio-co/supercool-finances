import { motion } from 'motion/react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';

import { useAuth } from '@/auth/auth-context';
import { IdentityCard } from '@/components/molecules/identity-card';
import { toastProblem } from '@/components/molecules/problem-toast';
import { useDemoMode } from '@/lib/demo-mode';
import { IDENTITIES } from '@/lib/directory';
import { listItem, stagger } from '@/lib/motion';

export function SignInPage() {
  const { session, signIn, isSigningIn } = useAuth();
  const demoMode = useDemoMode();
  const navigate = useNavigate();
  const [pendingSubject, setPendingSubject] = useState<string | null>(null);

  if (session) return <Navigate to="/" replace />;

  const choose = (subject: string): void => {
    setPendingSubject(subject);
    void signIn(subject)
      .then(() => navigate('/', { replace: true }))
      .catch((error: unknown) => {
        toastProblem(error);
      })
      .finally(() => {
        setPendingSubject(null);
      });
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center px-6 py-12">
      <div className="mb-10">
        <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-primary text-lg font-bold text-primary-foreground">
          $
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">Sign in as</h1>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
          There is no password here, and that is deliberate. A real deployment
          delegates authentication to an identity provider and never mints its
          own tokens; this demo route stands in for one, handing out a
          short-lived bearer token for whichever seeded identity you pick.
          Account ownership is checked against that token&rsquo;s subject, so
          the identity you choose is the money you can move.
        </p>
      </div>

      <motion.div
        variants={stagger}
        initial="initial"
        animate="animate"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {IDENTITIES.map((identity) => (
          <motion.div key={identity.subject} variants={listItem}>
            <IdentityCard
              identity={identity}
              onSelect={choose}
              pending={pendingSubject === identity.subject}
              disabled={isSigningIn}
            />
          </motion.div>
        ))}
      </motion.div>

      {demoMode ? (
        <p className="mt-10 text-xs text-muted-foreground">
          The API must be running with{' '}
          <code className="font-mono">DEMO_MODE=true</code> — token issuance
          exists nowhere else.
        </p>
      ) : (
        <p
          role="alert"
          className="mt-10 rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm"
        >
          This API refused to issue a token. It is running with{' '}
          <code className="font-mono text-xs">DEMO_MODE</code> off, and{' '}
          <code className="font-mono text-xs">POST /v1/auth/tokens</code> exists
          for the demo alone — a real deployment gets its tokens from an
          identity provider. Restart it with{' '}
          <code className="font-mono text-xs">DEMO_MODE=true</code> and pick an
          identity again.
        </p>
      )}
    </div>
  );
}
