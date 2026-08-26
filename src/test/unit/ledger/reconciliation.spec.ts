import { buildReconciliationReport } from '@/modules/ledger/domain/services/reconciliation';

const healthy = {
  totals: [{ currency: 'USD', debits: '10000', credits: '10000' }],
  discrepancies: [],
  chain: { entriesVerified: 3, breaks: [] },
  fxPosition: [],
  counts: { entries: 3, postings: 6, accounts: 4 },
};

describe('buildReconciliationReport', () => {
  it('reports a sound book as balanced', () => {
    expect(buildReconciliationReport(healthy)).toMatchObject({
      status: 'BALANCED',
      breakCount: 0,
    });
  });

  it('formats minor units as decimals for the reader', () => {
    const report = buildReconciliationReport(healthy);

    expect(report.trialBalance[0]).toMatchObject({
      debits: '100.00',
      credits: '100.00',
      difference: '0.00',
    });
  });

  it('flags a currency whose debits and credits disagree', () => {
    const report = buildReconciliationReport({
      ...healthy,
      totals: [{ currency: 'USD', debits: '10000', credits: '9900' }],
    });

    expect(report.status).toBe('BREAKS_FOUND');
    expect(report.trialBalance[0]).toMatchObject({
      balanced: false,
      difference: '1.00',
    });
  });

  it('adds up breaks from all three checks', () => {
    const report = buildReconciliationReport({
      ...healthy,
      totals: [{ currency: 'USD', debits: '10000', credits: '9900' }],
      discrepancies: [
        {
          accountId: 'customer:sergio:USD',
          currency: 'USD',
          materialised: '5000',
          recomputed: '4000',
        },
      ],
      chain: {
        entriesVerified: 3,
        breaks: [
          {
            entryId: 'e1',
            sequence: 2,
            reason: 'CONTENT_ALTERED' as const,
            expected: 'a',
            found: 'b',
          },
        ],
      },
    });

    expect(report.breakCount).toBe(3);
    expect(report.balanceDiscrepancies[0].difference).toBe('10.00');
  });

  it('reports an open FX position without counting it as a break', () => {
    const report = buildReconciliationReport({
      ...healthy,
      fxPosition: [
        { accountId: 'system:fx_clearing:USD', currency: 'USD', balance: '10000' },
        { accountId: 'system:fx_clearing:MXN', currency: 'MXN', balance: '-170000' },
      ],
    });

    // An open position is the business, not a fault.
    expect(report.status).toBe('BALANCED');
    expect(report.fxPosition[1].balance).toBe('-1700.00');
  });
});
