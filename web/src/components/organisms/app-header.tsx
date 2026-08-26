import { ChevronDown, LogOut, UserRoundCog } from 'lucide-react';
import { useNavigate } from 'react-router';

import { useAuth } from '@/auth/auth-context';
import { Button } from '@/components/atoms/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/atoms/ui/dropdown-menu';
import { TokenLife } from '@/components/molecules/token-life';
import { IDENTITIES } from '@/lib/directory';

export function AppHeader() {
  const { identity, session, secondsRemaining, signIn, signOut } = useAuth();
  const navigate = useNavigate();

  const switchTo = (subject: string): void => {
    void signIn(subject).then(() => {
      void navigate('/');
    });
  };

  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border px-5">
      <div className="min-w-0">
        <p className="text-sm font-medium leading-tight">
          {identity?.name ?? session?.subject ?? 'Signed out'}
        </p>
        <p className="font-mono text-xs text-muted-foreground">
          {session?.subject}
        </p>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <TokenLife secondsRemaining={secondsRemaining} />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              <UserRoundCog className="size-4" aria-hidden="true" />
              Switch
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Act as</DropdownMenuLabel>
            {IDENTITIES.map((candidate) => (
              <DropdownMenuItem
                key={candidate.subject}
                disabled={candidate.subject === session?.subject}
                onSelect={() => {
                  switchTo(candidate.subject);
                }}
              >
                <span className="font-medium">{candidate.name}</span>
                <span className="ml-auto font-mono text-xs text-muted-foreground">
                  {candidate.subject}
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                signOut();
                void navigate('/sign-in');
              }}
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
