import type { INestApplicationContext } from '@nestjs/common';

import { AppConfigService } from '@/shared/config';
import { Currency } from '@/shared/kernel/currency';

import { PostCashMovementHandler } from '../../application/commands/post-cash-movement';
import { PostFxTransferHandler } from '../../application/commands/post-fx-transfer';
import { PostTransferHandler } from '../../application/commands/post-transfer';
import type { IdempotentOutcome } from '../../application/idempotency';
import { GetBalanceHandler } from '../../application/queries/get-balance';
import { ReconcileHandler } from '../../application/queries/reconcile';
import { Account, AccountType } from '../../domain/entities/account';
import { FxQuote } from '../../domain/entities/fx-quote';
import type { RateProvider } from '../../domain/ports/rate-provider';
import type { UnitOfWork } from '../../domain/ports/unit-of-work';
import type { ReconciliationReport } from '../../domain/services/reconciliation';
import { RATE_PROVIDER, UNIT_OF_WORK } from '../../ledger.tokens';

const USD = Currency.fromCode('USD');
const MXN = Currency.fromCode('MXN');

const SERGIO = 'user-sergio';
const MARIA = 'user-maria';
const MERCHANT = 'user-merchant';

// Deposits arrive from the outside world, not from a customer.
const TELLER = 'system:seed';

const SERGIO_USD = 'customer:sergio:USD';
const SERGIO_MXN = 'customer:sergio:MXN';
const MARIA_USD = 'customer:maria:USD';
const MERCHANT_USD = 'customer:merchant:USD';

const SEED_QUOTE_ID = '00000000-0000-4000-8000-000000000005';
const SEED_QUOTE_TTL_MS = 10 * 60 * 1000;

// System accounts carry no owner and may go negative: the bank's own position.
const system = (id: string, currency: Currency, type: AccountType): Account =>
  Account.open({
    id,
    ownerId: null,
    type,
    currency,
    allowsNegativeBalance: true,
  });

// What the bank owes a customer: a liability, never below zero.
const customer = (id: string, ownerId: string, currency: Currency): Account =>
  Account.open({
    id,
    ownerId,
    type: AccountType.LIABILITY,
    currency,
    allowsNegativeBalance: false,
  });

const DEMO_ACCOUNTS: readonly Account[] = [
  system('system:settlement:USD', USD, AccountType.ASSET),
  system('system:settlement:MXN', MXN, AccountType.ASSET),
  system('system:fx_clearing:USD', USD, AccountType.LIABILITY),
  system('system:fx_clearing:MXN', MXN, AccountType.LIABILITY),
  customer(SERGIO_USD, SERGIO, USD),
  customer(SERGIO_MXN, SERGIO, MXN),
  customer(MARIA_USD, MARIA, USD),
  customer(MERCHANT_USD, MERCHANT, USD),
];

interface SeededAccount {
  id: string;
  created: boolean;
}

interface SeededEntry {
  key: string;
  description: string;
  entryId: string;
  replayed: boolean;
}

interface SeededBalance {
  accountId: string;
  currency: string;
  balance: string;
}

interface SeedSummary {
  accounts: SeededAccount[];
  entries: SeededEntry[];
  balances: SeededBalance[];
  reconciliation: ReconciliationReport;
}

// Every posting handler returns at least this much; the seed needs no more.
type PostedEntry = Promise<IdempotentOutcome<{ entryId: string }>>;

interface HistoryStep {
  key: string;
  description: string;
  post: () => PostedEntry;
}

async function openAccounts(unitOfWork: UnitOfWork): Promise<SeededAccount[]> {
  return unitOfWork.withTransaction(async (context) => {
    const opened: SeededAccount[] = [];

    for (const account of DEMO_ACCOUNTS) {
      // Checked, not caught: a duplicate key aborts the whole transaction.
      const existing = await context.accounts.findById(account.id);
      if (!existing) await context.accounts.insert(account);
      opened.push({ id: account.id, created: existing === null });
    }

    return opened;
  });
}

// Priced by the same RateProvider the API uses. The id is pinned because quoting
// is not idempotent: a fixed id lets a second run replay instead of re-pricing.
async function issueSeedQuote(
  unitOfWork: UnitOfWork,
  rates: RateProvider,
): Promise<string> {
  const rate = await rates.quote(USD, MXN);

  await unitOfWork.withTransaction(async (context) => {
    if (await context.quotes.findById(SEED_QUOTE_ID)) return;

    const quotedAt = new Date();
    await context.quotes.issue(
      FxQuote.issue({
        id: SEED_QUOTE_ID,
        rate,
        quotedAt,
        expiresAt: new Date(quotedAt.getTime() + SEED_QUOTE_TTL_MS),
      }),
    );
  });

  return rate.toDecimalString();
}

// Movements go through the same handlers the HTTP API calls, so the book left
// behind is one the system could actually have reached.
function historyOf(
  cash: PostCashMovementHandler,
  transfers: PostTransferHandler,
  fx: PostFxTransferHandler,
  quotedRate: string,
): HistoryStep[] {
  return [
    {
      key: 'seed-1',
      description: 'deposit 5000.00 USD to customer:sergio:USD',
      post: () =>
        cash.deposit({
          idempotencyKey: 'seed-1',
          actorId: TELLER,
          accountId: SERGIO_USD,
          amount: { amount: '5000.00', currency: 'USD' },
          reference: 'seed:opening-deposit-sergio',
        }),
    },
    {
      key: 'seed-2',
      description: 'deposit 1200.00 USD to customer:maria:USD',
      post: () =>
        cash.deposit({
          idempotencyKey: 'seed-2',
          actorId: TELLER,
          accountId: MARIA_USD,
          amount: { amount: '1200.00', currency: 'USD' },
          reference: 'seed:opening-deposit-maria',
        }),
    },
    {
      key: 'seed-3',
      description: 'transfer 250.00 USD sergio -> merchant',
      post: () =>
        transfers.execute({
          idempotencyKey: 'seed-3',
          actorId: SERGIO,
          fromAccountId: SERGIO_USD,
          toAccountId: MERCHANT_USD,
          amount: { amount: '250.00', currency: 'USD' },
          reference: 'seed:sergio-pays-merchant',
        }),
    },
    {
      key: 'seed-4',
      description: 'transfer 75.50 USD maria -> merchant',
      post: () =>
        transfers.execute({
          idempotencyKey: 'seed-4',
          actorId: MARIA,
          fromAccountId: MARIA_USD,
          toAccountId: MERCHANT_USD,
          amount: { amount: '75.50', currency: 'USD' },
          reference: 'seed:maria-pays-merchant',
        }),
    },
    {
      key: 'seed-5',
      description: `fx 400.00 USD customer:sergio:USD -> customer:sergio:MXN @ ${quotedRate}`,
      post: () =>
        fx.execute({
          idempotencyKey: 'seed-5',
          actorId: SERGIO,
          fromAccountId: SERGIO_USD,
          toAccountId: SERGIO_MXN,
          fromAmount: { amount: '400.00', currency: 'USD' },
          quoteId: SEED_QUOTE_ID,
          toCurrency: 'MXN',
          reference: 'seed:sergio-buys-pesos',
        }),
    },
    {
      key: 'seed-6',
      description: 'deposit 300.00 USD to customer:merchant:USD',
      post: () =>
        cash.deposit({
          idempotencyKey: 'seed-6',
          actorId: TELLER,
          accountId: MERCHANT_USD,
          amount: { amount: '300.00', currency: 'USD' },
          reference: 'seed:merchant-tops-up',
        }),
    },
  ];
}

// A small demo ledger: eight accounts, six movements, two currencies. Safe to
// re-run. Refuses in production — it writes to whatever DATABASE_URL points at.
export async function runSeed(
  app: INestApplicationContext,
): Promise<SeedSummary> {
  if (app.get(AppConfigService).isProduction) {
    throw new Error(
      'Refusing to seed: NODE_ENV is production. The seed writes demo ' +
        'movements to DATABASE_URL and is for development databases only.',
    );
  }

  const unitOfWork = app.get<UnitOfWork>(UNIT_OF_WORK);
  const balances = app.get(GetBalanceHandler);
  const reconcile = app.get(ReconcileHandler);

  const accounts = await openAccounts(unitOfWork);
  const quotedRate = await issueSeedQuote(
    unitOfWork,
    app.get<RateProvider>(RATE_PROVIDER),
  );

  const history = historyOf(
    app.get(PostCashMovementHandler),
    app.get(PostTransferHandler),
    app.get(PostFxTransferHandler),
    quotedRate,
  );

  // Sequential: the transfers spend what the deposits credited.
  const entries: SeededEntry[] = [];
  for (const step of history) {
    const outcome = await step.post();
    entries.push({
      key: step.key,
      description: step.description,
      entryId: outcome.result.entryId,
      replayed: outcome.replayed,
    });
  }

  const finalBalances: SeededBalance[] = [];
  for (const account of DEMO_ACCOUNTS) {
    finalBalances.push(await balances.execute({ accountId: account.id }));
  }

  return {
    accounts,
    entries,
    balances: finalBalances,
    reconciliation: await reconcile.execute(),
  };
}
