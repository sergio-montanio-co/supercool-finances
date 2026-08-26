import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AppProviders } from '@/app';
import { ReconciliationReport } from '@/components/organisms/reconciliation-report';
import type { Reconciliation } from '@/lib/api/types';

const SERGIO_USD = 'customer:sergio:USD';
const ENTRY = '11111111-1111-4111-8111-111111111111';

const EXPECTED_HASH = 'a'.repeat(64);
const FOUND_HASH = 'b'.repeat(64);

const BALANCED: Reconciliation = {
  status: 'BALANCED',
  counts: { entries: 12, postings: 26, accounts: 8 },
  trialBalance: [
    {
      currency: 'USD',
      debits: '1500.00',
      credits: '1500.00',
      difference: '0.00',
      balanced: true,
    },
    {
      currency: 'MXN',
      debits: '8525.00',
      credits: '8525.00',
      difference: '0.00',
      balanced: true,
    },
  ],
  balanceDiscrepancies: [],
  chain: { entriesVerified: 12, breaks: [] },
  fxPosition: [
    { accountId: 'system:fx_clearing:USD', currency: 'USD', balance: '400.00' },
    {
      accountId: 'system:fx_clearing:MXN',
      currency: 'MXN',
      balance: '-6820.00',
    },
  ],
  breakCount: 0,
};

// The same book after somebody edited one posting: the entry stops balancing,
// stops hashing to its stored hash, and stops agreeing with the account.
const BREAKS_FOUND: Reconciliation = {
  ...BALANCED,
  status: 'BREAKS_FOUND',
  trialBalance: [
    {
      currency: 'USD',
      debits: '1550.00',
      credits: '1500.00',
      difference: '50.00',
      balanced: false,
    },
    BALANCED.trialBalance[1]!,
  ],
  balanceDiscrepancies: [
    {
      accountId: SERGIO_USD,
      currency: 'USD',
      materialised: '300.00',
      recomputed: '250.00',
      difference: '50.00',
    },
  ],
  chain: {
    entriesVerified: 12,
    breaks: [
      {
        entryId: ENTRY,
        sequence: 7,
        reason: 'CONTENT_ALTERED',
        expected: EXPECTED_HASH,
        found: FOUND_HASH,
      },
    ],
  },
  breakCount: 3,
};

function renderReport(report: Reconciliation) {
  return render(
    <AppProviders>
      <ReconciliationReport report={report} />
    </AppProviders>,
  );
}

describe('the reconciliation report', () => {
  it('reports a sound book as three clean checks and an FX position that is not one', () => {
    renderReport(BALANCED);

    expect(screen.getAllByText('Clean')).toHaveLength(3);
    expect(screen.queryByText('Out')).not.toBeInTheDocument();

    expect(
      screen.getByText(/entries re-hashed from the genesis hash forward/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Every stored balance equals the sum of the postings behind it. Nothing holds a figure the journal cannot account for.',
      ),
    ).toBeInTheDocument();

    // Both currencies total to the same figure on each side.
    expect(screen.getAllByLabelText('1500.00')).toHaveLength(2);
    expect(screen.getAllByLabelText('8525.00')).toHaveLength(2);

    // The FX legs are an open position, not a check that failed to balance:
    // 400 dollars against 6,820 pesos is the desk holding what it bought.
    expect(screen.getByText('Position, not a check')).toBeInTheDocument();
    expect(screen.getByLabelText('400.00 USD')).toBeInTheDocument();
    expect(screen.getByLabelText('-6820.00 MXN')).toBeInTheDocument();
    expect(screen.getByText('Short MXN')).toBeInTheDocument();
  });

  it('names each break and the check that caught it', () => {
    renderReport(BREAKS_FOUND);

    // One per section: trial balance, balance discrepancies, hash chain.
    expect(screen.getAllByText('1 break')).toHaveLength(3);
    expect(screen.getByText('Out')).toBeInTheDocument();

    // The stored balance and the postings behind it, side by side.
    expect(screen.getByLabelText('300.00 USD')).toBeInTheDocument();
    expect(screen.getByLabelText('250.00 USD')).toBeInTheDocument();
    expect(screen.getByText('Sergio · USD')).toBeInTheDocument();

    expect(screen.getByText('Content altered')).toBeInTheDocument();
    expect(screen.getByText('CONTENT_ALTERED')).toBeInTheDocument();
    expect(screen.getByText('sequence 7')).toBeInTheDocument();

    // Both hashes are on screen in full, because "they differ" is the claim.
    expect(
      screen.getByLabelText(`Copy Expected hash ${EXPECTED_HASH}`),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText(`Copy Found hash ${FOUND_HASH}`),
    ).toBeInTheDocument();

    // Reported either way — an open position is the business, not a fault.
    expect(screen.getByText('Position, not a check')).toBeInTheDocument();
  });
});
