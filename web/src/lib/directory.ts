import type { Currency } from './api/types';

// The API has no "list accounts" route — deliberately, since account discovery
// is not something a customer token should be able to do. This mirrors
// `src/modules/ledger/infrastructure/seed/seed.ts` and is the only place in
// the app that hardcodes an account id.
export interface DemoAccount {
  id: string;
  currency: Currency;
  label: string;
}

export interface DemoIdentity {
  // Token subject. The ownership guard compares this to the account owner.
  subject: string;
  name: string;
  initials: string;
  role: string;
  accounts: DemoAccount[];
}

export const IDENTITIES: readonly DemoIdentity[] = [
  {
    subject: 'user-sergio',
    name: 'Sergio',
    initials: 'S',
    role: 'Holds USD and MXN — the only identity that can move money across currencies.',
    accounts: [
      { id: 'customer:sergio:USD', currency: 'USD', label: 'Sergio · USD' },
      { id: 'customer:sergio:MXN', currency: 'MXN', label: 'Sergio · MXN' },
    ],
  },
  {
    subject: 'user-maria',
    name: 'María',
    initials: 'M',
    role: 'A single USD account. The usual counterparty for a transfer.',
    accounts: [
      { id: 'customer:maria:USD', currency: 'USD', label: 'María · USD' },
    ],
  },
  {
    subject: 'user-merchant',
    name: 'Merchant',
    initials: 'MC',
    role: 'Receives payments. A single USD account.',
    accounts: [
      {
        id: 'customer:merchant:USD',
        currency: 'USD',
        label: 'Merchant · USD',
      },
    ],
  },
];

// The bank's own accounts. Nobody signs in as these.
export const SYSTEM_ACCOUNTS: readonly DemoAccount[] = [
  {
    id: 'system:settlement:USD',
    currency: 'USD',
    label: 'Settlement · USD',
  },
  {
    id: 'system:settlement:MXN',
    currency: 'MXN',
    label: 'Settlement · MXN',
  },
  {
    id: 'system:fx_clearing:USD',
    currency: 'USD',
    label: 'FX clearing · USD',
  },
  {
    id: 'system:fx_clearing:MXN',
    currency: 'MXN',
    label: 'FX clearing · MXN',
  },
];

// Everything a customer could be sent money by name. System accounts are the
// bank's own side of an entry, not somewhere a person picks from a list.
export const CUSTOMER_ACCOUNTS: readonly DemoAccount[] = IDENTITIES.flatMap(
  (identity) => identity.accounts,
);

export const ALL_ACCOUNTS: readonly DemoAccount[] = [
  ...CUSTOMER_ACCOUNTS,
  ...SYSTEM_ACCOUNTS,
];

export function identityBySubject(subject: string): DemoIdentity | undefined {
  return IDENTITIES.find((identity) => identity.subject === subject);
}

export function accountsOf(subject: string): readonly DemoAccount[] {
  return identityBySubject(subject)?.accounts ?? [];
}

export function accountById(accountId: string): DemoAccount | undefined {
  return ALL_ACCOUNTS.find((account) => account.id === accountId);
}

// Every account that is not the caller's — the transfer destinations.
export function counterpartiesFor(subject: string): readonly DemoAccount[] {
  const mine = new Set(accountsOf(subject).map((account) => account.id));
  return CUSTOMER_ACCOUNTS.filter((account) => !mine.has(account.id));
}

// Where a same-currency transfer can land: any customer account holding the
// same currency, except the one the money is leaving. The ledger refuses a
// cross-currency plain transfer and a transfer to self, so neither is offered.
export function sameCurrencyDestinations(
  sourceAccountId: string,
  currency: Currency,
): readonly DemoAccount[] {
  return CUSTOMER_ACCOUNTS.filter(
    (account) =>
      account.currency === currency && account.id !== sourceAccountId,
  );
}

export function isSystemAccount(accountId: string): boolean {
  return accountId.startsWith('system:');
}

// Display name for an account id, falling back to the raw id.
export function labelForAccount(accountId: string): string {
  return accountById(accountId)?.label ?? accountId;
}
