# SuperCool Ledger

A multi-currency ledger service built on immutable double-entry accounting.

Every movement of money is recorded as a balanced journal entry that cannot be
modified or deleted. An account balance is not a field that gets updated — it
is the projection of its postings. That makes the system verifiable: at any
moment the whole book can be recomputed from scratch and checked.

---

## Run it

Requires **Node 20+**. No database or Docker needed to run the domain and its
tests — that is the point of the hexagonal boundary, not an accident.

```bash
npm install
npm run test:unit    # full domain suite, under 2s
```

<!-- Pending to update: make up / make test / make migrate once persistence lands -->

---

## Architecture

**One deployable service, internally a hexagonal modular monolith.**

The brief suggests microservices. A ledger is a *consistency boundary*: the
double-entry invariant must hold atomically. Splitting accounts and entries
into separate services would force distributed transactions or compensating
sagas — and a compensating saga in a ledger means there is an instant where
the books do not balance. That is not an acceptable intermediate state in
accounting; it is a wrong book.

So the correct service boundary is *the ledger as a whole*, with hard internal
module boundaries so a future split has its seam already drawn.

Everything under `src/shared/kernel/` and `src/modules/*/domain/` is plain
TypeScript — no framework, no ORM, no HTTP. See
[ADR-001](docs/adr/20260822-192512-modular-monolith.md).

<!-- Pending to update: automated architecture test, deployment topology -->

---

## Domain model

### Customer balances are liabilities

A customer deposit gives the bank an asset (cash) and a debt (it owes the
customer). So **increasing a customer balance is a credit**, not a debit.

| Type | Normal balance | Example |
|---|---|---|
| `ASSET` | Debit | `system:settlement:USD` |
| `LIABILITY` | Credit | `customer:{id}:USD` |
| `EQUITY` | Credit | Bank capital |
| `REVENUE` | Credit | `system:fx_revenue:MXN` |
| `EXPENSE` | Debit | Third-party fees |

That whole table collapses into `normalBalanceOf()` and one method:
`Account.signedDelta()` returns the amount when a posting lands on the
account's normal side, and its negative otherwise.

### The invariant: entries balance per currency, not in total

```
for every currency c in the entry:
    Σ debits(c) === Σ credits(c)
```

Adding 100 USD to 1,700 MXN means nothing — different units. A currency
exchange is therefore one entry with four postings and two independently
balanced blocks:

```
ENTRY · FX_TRANSFER · USD/MXN 17.00000000

  USD BLOCK
    DEBIT    customer:sergio:USD          100.00     liability ↓
    CREDIT   system:fx_clearing:USD       100.00
    Σ debits 100.00 === Σ credits 100.00             balances

  MXN BLOCK
    DEBIT    system:fx_clearing:MXN     1,700.00
    CREDIT   customer:sergio:MXN        1,700.00     liability ↑
    Σ debits 1,700.00 === Σ credits 1,700.00         balances
```

The two clearing accounts do **not** cancel each other out, and that is
correct: their net cross-currency imbalance *is* the bank's FX position.

The inverse case is explicitly covered by tests — debiting 100 USD and
crediting 100 MXN is rejected, even though the numbers match if you ignore
currency.

### Three rules worth stating

- **Posting amounts are always positive.** Direction carries the sign. Signed
  amounts would let a −100 debit and a 100 credit balance by accident.
- **History is never rewritten.** A correction is a new reversal entry.
  Flipping every posting preserves balance as a property of the model.
- **Creating is not rehydrating.** `open()` applies creation rules;
  `rehydrate()` restores stored state, so a closed account does not come back
  active. `JournalEntry.rehydrate()` re-validates the invariant on read as
  defence against rows altered outside the application.

---

## Guarantees

Each row is a promise, the mechanism behind it, and the test that proves it.

| Guarantee | Mechanism | Evidence |
|---|---|---|
| No cent drift | `Money` over `bigint` minor units; decimal strings in, never `number`; half-even rounding | `unit/kernel/money.spec.ts` |
| No currency mixing | One account, one currency; cross-currency operations throw `CurrencyMismatchError` | `unit/kernel/money.spec.ts` |
| Correct precision per currency | `Currency` carries its decimal exponent — USD 2, JPY 0; nothing assumes ×100 | `unit/kernel/money.spec.ts` |
| Impossible rates rejected | `ExchangeRate` validates positivity and scale, and carries its direction | `unit/kernel/exchange-rate.spec.ts` |
| Books always balance, per currency | Invariant asserted before construction — an unbalanced `JournalEntry` cannot exist in memory | `unit/ledger/journal-entry.spec.ts` |
| Sign lives in direction | `Posting` rejects zero and negative amounts | `unit/ledger/posting.spec.ts` |
| Immutable history | Entries and postings frozen; corrections are reversals | `unit/ledger/journal-entry.spec.ts` |
| Deadlock-free by construction | `involvedAccountIds()` returns a deterministic order for row locking | `unit/ledger/journal-entry.spec.ts` |

<!-- Pending to update: concurrency, idempotency, at-least-once delivery,
     tamper evidence, reconciliation, authz, rate limiting, graceful shutdown -->

---

## Project structure

```
src/
├── shared/kernel/                    generic financial primitives
│   ├── decimal.ts                    parsing, formatting, half-even division
│   ├── domain-error.ts               error base with stable machine code
│   ├── currency.ts                   ISO currency + decimal exponent
│   ├── money.ts                      exact amounts over bigint
│   └── exchange-rate.ts              directed rate, fixed scale
│
└── modules/ledger/domain/            the accounting context
    ├── value-objects/                direction, account type and status
    ├── entities/                     posting, account, journal-entry
    ├── services/
    │   └── double-entry.validator.ts THE INVARIANT
    └── errors/                       domain errors with stable codes

test/
├── unit/kernel/    unit/ledger/    fixtures/
```

`shared/kernel` holds concepts any context could use — money, currency, rate.
`modules/ledger/domain` holds concepts that only exist in a ledger — account,
posting, entry. Dependencies always point inward.

<!-- Pending to update: application/, infrastructure/, iam/, fx/,
     reconciliation/, infra/terraform/, web/ -->

---

## Testing

```bash
npm run test:unit    # pure domain, no IO
```

<!-- Pending to update: integration, concurrency, e2e, arch, dead-code -->

---

## AI usage

See [AI_USAGE.md](AI_USAGE.md).

<!-- Pending to update: error matrix, caching strategy, deployment,
     trade-offs and deliberate scope cuts -->