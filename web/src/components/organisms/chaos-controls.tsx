import { Biohazard } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/atoms/ui/button';
import { Label } from '@/components/atoms/ui/label';
import { NativeSelect } from '@/components/atoms/ui/native-select';
import { ConfirmDialog } from '@/components/molecules/confirm-dialog';
import { EntryPicker } from '@/components/molecules/entry-picker';
import { useRecentEntries } from '@/features/accounts/recent-entries';
import { useTamper } from '@/features/demo/mutations';
import { useDemoMode } from '@/lib/demo-mode';
import type { TamperKind, TamperResult } from '@/lib/api/types';
import type { DemoAccount } from '@/lib/directory';
import { TAMPER_CONTROLS, type TamperControl } from '@/lib/reconciliation';

export interface ChaosControlsProps {
  accounts: readonly DemoAccount[];
  onTampered: (result: TamperResult) => void;
}

export function ChaosControls({ accounts, onTampered }: ChaosControlsProps) {
  const demoMode = useDemoMode();
  const tamper = useTamper();
  const recent = useRecentEntries(accounts);

  const [openKind, setOpenKind] = useState<TamperKind | null>(null);
  const [accountTarget, setAccountTarget] = useState('');
  const [entryTarget, setEntryTarget] = useState<string | null>(null);

  const open = TAMPER_CONTROLS.find((control) => control.kind === openKind);
  const selectedAccount = accountTarget || (accounts[0]?.id ?? '');
  const target = open?.target === 'account' ? selectedAccount : entryTarget;

  const close = (): void => {
    setOpenKind(null);
  };

  const confirm = (control: TamperControl): void => {
    if (!target) return;
    tamper.mutate(
      { kind: control.kind, target },
      {
        onSuccess: (result) => {
          close();
          onTampered(result);
        },
      },
    );
  };

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-destructive/30 bg-destructive/[0.03] p-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Biohazard className="size-5 text-break" aria-hidden="true" />
          <h2 className="text-lg font-semibold tracking-tight">
            Break it on purpose
          </h2>
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          A report that has only ever said <em>balanced</em> is not evidence of
          anything. These three controls write damage no application code path
          can write — reaching around the ledger and, for two of them, turning
          off the append-only triggers first. Then the report above is asked
          again. It is demo-mode only, it is logged at warn level with the
          calling subject, and there is no route like it in a real deployment.
        </p>
      </div>

      {demoMode ? (
        <>
          <div className="flex flex-wrap gap-3">
            {TAMPER_CONTROLS.map((control) => (
              <Button
                key={control.kind}
                variant="outline"
                className="border-destructive/40 text-break hover:bg-destructive/10 hover:text-break"
                disabled={tamper.isPending}
                onClick={() => {
                  setOpenKind(control.kind);
                }}
              >
                {control.label}
              </Button>
            ))}
          </div>

          <p className="rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            Nothing here repairs anything, and no button above will pretend to.
            A ledger cannot be un-broken by the screen that reports it — the
            damage is in the database. Run{' '}
            <code className="font-mono text-xs text-foreground">
              make reset &amp;&amp; make migrate &amp;&amp; make seed
            </code>{' '}
            to get a clean book back.
          </p>
        </>
      ) : (
        <p className="rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
          Not available on this API.{' '}
          <code className="font-mono text-xs text-foreground">
            POST /v1/demo/tamper
          </code>{' '}
          is not registered when{' '}
          <code className="font-mono text-xs text-foreground">DEMO_MODE</code>{' '}
          is off, so there is no route to press — the report above is unaffected,
          because reconciliation is an audit endpoint rather than a demo one.
        </p>
      )}

      {open && demoMode ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) close();
          }}
          destructive
          title={open.label}
          description="This writes damage directly to the database, behind the ledger's back. Read what it does before agreeing to it."
          consequence={
            <>
              <p>{open.breaks}</p>
              <p className="mt-2 text-muted-foreground">
                <span className="font-medium text-foreground">
                  Then expect:
                </span>{' '}
                {open.caught}
              </p>
            </>
          }
          confirmLabel="Break it"
          pendingLabel="Breaking…"
          pending={tamper.isPending}
          confirmDisabled={!target}
          onConfirm={() => {
            confirm(open);
          }}
        >
          {open.target === 'account' ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor="tamper-account">Account to corrupt</Label>
              <NativeSelect
                id="tamper-account"
                value={selectedAccount}
                onChange={(event) => {
                  setAccountTarget(event.target.value);
                }}
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium">Entry to corrupt</span>
              <EntryPicker
                name={`tamper-entry-${open.kind}`}
                entries={recent.entries}
                value={entryTarget}
                onChange={setEntryTarget}
                isPending={recent.isPending}
                isError={recent.isError}
              />
            </div>
          )}
        </ConfirmDialog>
      ) : null}
    </section>
  );
}
