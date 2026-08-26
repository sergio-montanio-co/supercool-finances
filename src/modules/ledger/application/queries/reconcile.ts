import { UnitOfWork } from '../../domain/ports/unit-of-work';
import {
  ReconciliationReport,
  buildReconciliationReport,
} from '../../domain/services/reconciliation';

export class ReconcileHandler {
  constructor(private readonly unitOfWork: UnitOfWork) {}

  execute(): Promise<ReconciliationReport> {
    return this.unitOfWork.withTransaction(async (context) => {
      // One transaction for all four reads, so the report describes a single
      // consistent moment rather than four slightly different ones.
      const [totals, discrepancies, fxPosition, counts, chain] =
        await Promise.all([
          context.reconciliation.trialBalance(),
          context.reconciliation.balanceDiscrepancies(),
          context.reconciliation.fxPosition(),
          context.reconciliation.counts(),
          context.journal.verifyHashChain(),
        ]);

      return buildReconciliationReport({
        totals,
        discrepancies,
        fxPosition,
        counts,
        chain,
      });
    });
  }
}
