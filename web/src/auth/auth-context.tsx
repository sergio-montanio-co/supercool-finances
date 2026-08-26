import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { api } from '@/lib/api/endpoints';
import { ProblemError } from '@/lib/api/problem';
import { observeTokenIssuance } from '@/lib/demo-mode';
import { setAccessToken } from '@/lib/api/token-store';
import { identityBySubject, type DemoIdentity } from '@/lib/directory';
import { clearReversalIndex } from '@/lib/reversal-index';

const STORAGE_KEY = 'supercool.auth';

// Re-mint this long before expiry, so no request is ever sent with a dead token.
export const REMINT_THRESHOLD_SECONDS = 60;

interface Session {
  subject: string;
  token: string;
  // Epoch milliseconds.
  expiresAt: number;
}

export interface AuthValue {
  session: Session | null;
  identity: DemoIdentity | null;
  secondsRemaining: number;
  isSigningIn: boolean;
  signIn: (subject: string) => Promise<void>;
  signOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

function readStoredSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (
      typeof parsed.subject !== 'string' ||
      typeof parsed.token !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    // A token that is already dead is not a session, it is litter.
    return parsed.expiresAt > Date.now() ? (parsed as Session) : null;
  } catch {
    return null;
  }
}

function storeSession(session: Session | null): void {
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private-mode storage failures must not cost the user their session: the
    // in-memory token still works for this tab.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  // In memory as well as in sessionStorage: the store is what survives a
  // reload, the module-level token is what every request actually reads.
  const [session, setSession] = useState<Session | null>(() => {
    const restored = readStoredSession();
    setAccessToken(restored?.token ?? null);
    return restored;
  });

  const [isSigningIn, setIsSigningIn] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const reminting = useRef(false);

  const adopt = useCallback((next: Session) => {
    setAccessToken(next.token);
    storeSession(next);
    setSession(next);
  }, []);

  const mint = useCallback(
    async (subject: string): Promise<Session> => {
      let issued;
      try {
        issued = await api.issueToken(subject);
      } catch (error) {
        // The one route that can only answer in demo mode, answering.
        if (error instanceof ProblemError && error.status === 403) {
          observeTokenIssuance(false);
        }
        throw error;
      }

      observeTokenIssuance(true);
      const next: Session = {
        subject,
        token: issued.accessToken,
        expiresAt: Date.now() + issued.expiresIn * 1000,
      };
      adopt(next);
      return next;
    },
    [adopt],
  );

  const signIn = useCallback(
    async (subject: string) => {
      setIsSigningIn(true);
      try {
        // Whatever the previous identity could see, this one must not.
        queryClient.clear();
        clearReversalIndex();
        await mint(subject);
      } finally {
        setIsSigningIn(false);
      }
    },
    [mint, queryClient],
  );

  const signOut = useCallback(() => {
    setAccessToken(null);
    storeSession(null);
    setSession(null);
    queryClient.clear();
    clearReversalIndex();
  }, [queryClient]);

  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [session]);

  const secondsRemaining = session
    ? Math.max(0, Math.ceil((session.expiresAt - now) / 1000))
    : 0;

  useEffect(() => {
    if (!session || reminting.current) return;
    if (secondsRemaining > REMINT_THRESHOLD_SECONDS) return;

    reminting.current = true;
    void mint(session.subject)
      .then(() => {
        reminting.current = false;
      })
      .catch(() => {
        // Left latched on purpose. The countdown ticks every second, so
        // clearing this here would re-fire against a dead API once a second
        // until the token expires. One attempt is enough; the expiry effect
        // signs the user out.
      });
  }, [mint, secondsRemaining, session]);

  useEffect(() => {
    if (session && secondsRemaining === 0) signOut();
  }, [secondsRemaining, session, signOut]);

  const value = useMemo<AuthValue>(
    () => ({
      session,
      identity: session ? (identityBySubject(session.subject) ?? null) : null,
      secondsRemaining,
      isSigningIn,
      signIn,
      signOut,
    }),
    [isSigningIn, secondsRemaining, session, signIn, signOut],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthValue {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
