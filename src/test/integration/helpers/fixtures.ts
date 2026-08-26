import { randomUUID } from 'node:crypto';

import { Account } from '@/modules/ledger/domain/entities/account';
import { FxQuote } from '@/modules/ledger/domain/entities/fx-quote';
import { LedgerContext } from '@/modules/ledger/domain/ports/unit-of-work';
import { UnitOfWork } from '@/modules/ledger/domain/ports/unit-of-work';
import { Currency } from '@/shared/kernel/currency';
import { ExchangeRate } from '@/shared/kernel/exchange-rate';

/**
 * Integration specs use the same pure builders as the unit suite, plus the one
 * thing that needs a transaction. Re-exported here so a spec has a single
 * import for its fixtures.
 */
export * from '../../fixtures/entries';

export async function seedAccounts(
  context: LedgerContext,
  accounts: Account[],
): Promise<void> {
  for (const item of accounts) {
    await context.accounts.insert(item);
  }
}

export interface QuoteOptions {
  id?: string;
  quotedAt?: Date;
  ttlMs?: number;
}

// Issued through the port, so a spec cannot create an impossible quote.
export async function issueQuote(
  unitOfWork: UnitOfWork,
  rate: string,
  from: Currency,
  to: Currency,
  options: QuoteOptions = {},
): Promise<string> {
  const id = options.id ?? randomUUID();
  const quotedAt = options.quotedAt ?? new Date();

  await unitOfWork.withTransaction((context) =>
    context.quotes.issue(
      FxQuote.issue({
        id,
        rate: ExchangeRate.of(rate, from, to),
        quotedAt,
        expiresAt: new Date(quotedAt.getTime() + (options.ttlMs ?? 300_000)),
      }),
    ),
  );

  return id;
}
