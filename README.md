# SuperCool Ledger

A multi-currency ledger service built on immutable double-entry accounting.

Every movement of money is recorded as a balanced journal entry that cannot be
modified or deleted. An account balance is not a field that gets updated — it
is the projection of its postings. That makes the system verifiable: at any
moment the whole book can be recomputed from scratch and checked.

---

## Run it

Requires **Node 20+** and **Docker**.

```bash
cp .env.example .env
yarn install

yarn test:unit             # pure domain, no IO, no Docker needed

make up                    # Postgres 16, waits for healthcheck
make migrate               # schema, triggers and constraints
yarn test:integration      # real database

yarn test:arch             # the domain may not import the framework
yarn test:dead-code        # unused files, exports and dependencies
```

The domain suite runs without a database at all. That separation is the point
of the hexagonal boundary, not an accident.

<!-- Pending to update: make seed, make demo, e2e -->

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
TypeScript — no framework, no ORM, no HTTP. The domain declares the ports it
needs; `infrastructure/` implements them. Both rules are enforced in CI rather
than asserted here: `yarn test:arch` fails the build if the domain reaches for
the framework, for persistence, or for a row type.

**No ORM entities.** TypeORM is used for connection pooling and transaction
management only; queries are explicit parameterised SQL. In a ledger the
queries *are* the interesting part — row locks, deferred constraints,
aggregations — and hiding them behind an ORM makes them harder to reason about
and harder to review. There are no ORM entities to confuse with domain
entities: just row types and explicit mappers, both living in the adapter.

See [ADR-001](docs/adr/20260822-192512-modular-monolith.md) and
[ADR-002](docs/adr/20260825-132054-pessimistic-locking.md).

<!-- Pending to update: deployment topology -->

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

That whole table collapses into one method: `Account.signedDelta()` returns
the amount when a posting lands on the account's normal side, and its negative
otherwise. The persistence layer never learns what a debit is — it just adds
signed numbers.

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
currency. That rejection happens twice: in the domain before the object is
constructed, and again in the database at `COMMIT`.

### Four rules worth stating

- **Posting amounts are always positive.** Direction carries the sign. Signed
  amounts would let a −100 debit and a 100 credit balance by accident.
- **History is never rewritten.** A correction is a new reversal entry.
  Flipping every posting preserves balance as a property of the model.
- **Creating is not rehydrating.** `open()` applies creation rules;
  `rehydrate()` restores stored state, so a closed account does not come back
  active. `JournalEntry.rehydrate()` re-validates the invariant on read as
  defence against rows altered outside the application.
- **Stored values are parsed, not cast.** `toAccountType`, `toAccountStatus`,
  `toEntryType` and `toDirection` refuse anything the domain does not
  recognise. A row written around the model fails loudly instead of becoming
  an entity in an impossible state.

---

## Persistence

### Two layers of defence

The database is the last line, not the only one. Every domain invariant that
can be expressed in the schema is expressed there too.

A `DEFERRABLE INITIALLY DEFERRED` constraint trigger re-checks per-currency
balance at `COMMIT`, once every posting of the entry has been inserted. The
consequence is worth stating plainly: **Postgres rejects an unbalanced entry
even if the application is bypassed entirely and someone writes from `psql`.**

Alongside it, `BEFORE UPDATE OR DELETE` triggers make `journal_entries` and
`postings` append-only, a `CHECK (amount_minor > 0)` mirrors the positive
amount rule, and a partial unique index on `reversal_of` means an entry can be
reversed at most once.

### Concurrency: deterministic lock ordering

Balances are locked with:

```sql
SELECT ... FROM account_balances
 WHERE account_id = ANY($1)
 ORDER BY account_id
   FOR UPDATE
```

The `ORDER BY` is the whole strategy. If transfer A→B locked A then B while
B→A locked B then A, both would wait forever. Taking locks in the same order
every time makes deadlock impossible by construction rather than unlikely.
`JournalEntry.involvedAccountIds()` returns that order, sorted and deduplicated.

Isolation is `READ COMMITTED`, stated explicitly in the code: correctness comes
from the row locks, so `SERIALIZABLE` would add serialization-failure retries
without adding a guarantee we rely on.

### Unit of work

Repositories and the idempotency store are constructed with a `QueryRunner` and
only exist inside `UnitOfWork.withTransaction(...)`. A use case cannot obtain
one outside a transaction, so writing the entry, updating balances and
recording the idempotency outcome *share one transaction by construction* — it
is not something a developer has to remember.

### Idempotency

`INSERT ... ON CONFLICT (key) DO NOTHING RETURNING key`, then the work, then
`complete()` — all in the same transaction. If a row comes back the caller owns
the operation; otherwise the stored record decides: a different request hash is
a conflict, a completed record is replayed, an unfinished one is still in
flight.

Two properties fall out of putting the claim inside the transaction. A second
request with the same key blocks on the conflicting insert until the first
commits or rolls back, so concurrency is serialised by Postgres for free. And
if the first rolls back the record disappears with it, so the retry executes
for real — which is correct, because nothing happened. Completing outside the
transaction would allow the opposite and far worse case: a record marked
`COMPLETED` for an entry that rolled back, answering a customer's retry with
success for money that never moved.

### Errors are translated by the layer that owns them

`SQLSTATE 23514` covers every `CHECK` in the schema, so the repository
distinguishes them by constraint name and raises the matching domain error. The
per-currency balance trigger is deliberately absent from that mapping: being
deferred, it fires at `COMMIT`, so the unit of work translates it instead — and
not into a validation error. The domain refuses to build an unbalanced entry,
so a database that still rejects one means the model was bypassed. That is a
`LedgerIntegrityError`: a 5xx and a page, not a message for a customer.

<!-- Pending to update: outbox, hash chain, reconciliation -->

### Known limitation: hot system accounts

FX clearing and settlement accounts participate in every exchange, so their
balance rows are contended under load. Locking every involved account in
deterministic order keeps this correct but not fast. At real volume these
accounts would be partitioned into per-shard sub-accounts aggregated
periodically. Correctness first; that optimisation was out of scope here.

---

## Guarantees

Each row is a promise, the mechanism behind it, and the test that proves it.

| Guarantee | Mechanism | Evidence |
|---|---|---|
| No cent drift | `Money` over `bigint` minor units; decimal strings in, never `number`; half-even rounding | `unit/money.spec.ts` |
| No currency mixing | One account, one currency; cross-currency operations throw `CurrencyMismatchError` | `unit/money.spec.ts` |
| Correct precision per currency | `Currency` carries its decimal exponent — USD 2, JPY 0; nothing assumes ×100 | `unit/money.spec.ts` |
| Impossible rates rejected | `ExchangeRate` validates positivity and scale, and carries its direction | `unit/exchange-rate.spec.ts` |
| Books always balance, per currency | Invariant asserted before construction — an unbalanced `JournalEntry` cannot exist in memory | `unit/ledger/journal-entry.spec.ts` |
| …and hold even if the app is bypassed | Deferred constraint trigger re-checks per-currency balance at `COMMIT`, so unbalanced entries cannot be written from `psql` either | `integration/ledger/persistence.invariants.integration.spec.ts` |
| Sign lives in direction | `Posting` rejects zero and negative amounts; `CHECK (amount_minor > 0)` mirrors it in the schema | `unit/ledger/posting.spec.ts` |
| Immutable history | Entries and postings frozen in memory; `BEFORE UPDATE OR DELETE` triggers reject mutation in the database | `integration/ledger/persistence.append-only.integration.spec.ts` |
| Deadlock-free concurrent writes | Row locks via `ORDER BY account_id ... FOR UPDATE`, always in the same order | `unit/ledger/journal-entry.spec.ts` |
| Atomic writes | Repositories exist only inside `UnitOfWork.withTransaction`, so entry, balances and idempotency share one transaction | `integration/ledger/persistence.unit-of-work.integration.spec.ts` |
| Retries do not duplicate money | Idempotency key with request hash and stored response; `ON CONFLICT DO NOTHING` serialises concurrent retries | `integration/ledger/persistence.idempotency.integration.spec.ts` |
| A failed attempt frees its key | The claim shares the transaction with the postings, so a rollback lets the retry execute for real | `integration/ledger/persistence.idempotency.integration.spec.ts` |
| Corrupt rows fail loudly | Stored enums are parsed at the mapper boundary, never cast | `unit/ledger/account.spec.ts` |
| Driver failures do not leak | Check violations are translated to domain errors by constraint name; the deferred one becomes `LedgerIntegrityError` at commit | `integration/ledger/persistence.invariants.integration.spec.ts` |
| No precision loss crossing the driver | `BIGINT` columns read as strings and converted with `BigInt()`, never `Number()` | `integration/ledger/persistence.balances.integration.spec.ts` |
| Balances are verifiable | Materialised balance can be recomputed from postings and compared | `integration/ledger/persistence.balances.integration.spec.ts` |

<!-- Pending to update: at-least-once delivery, tamper evidence,
     reconciliation, authz, rate limiting, graceful shutdown -->

---

## Project structure

```
migrations/
└── 001_initial_schema.sql            tables, triggers, constraints

src/
├── shared/kernel/                    generic financial primitives
│   ├── decimal.ts                    parsing, formatting, half-even division
│   ├── domain-error.ts               error base with stable machine code
│   ├── currency.ts                   ISO currency + decimal exponent
│   ├── money.ts                      exact amounts over bigint
│   └── exchange-rate.ts              directed rate, fixed scale
│
└── modules/ledger/
    ├── domain/                       the accounting context — pure TypeScript
    │   ├── value-objects/direction.ts
    │   ├── entities/                 posting, account, journal-entry
    │   ├── services/
    │   │   └── double-entry.validator.ts   THE INVARIANT
    │   ├── ports/                    account, journal, balance, idempotency,
    │   │                             unit-of-work
    │   └── errors/                   domain errors with stable codes
    │
    └── infrastructure/persistence/   adapters — the only place SQL lives
        ├── unit-of-work.postgres.ts  transaction boundary
        ├── idempotency.store.ts      claim / complete / replay / conflict
        ├── mappers/                  row ⇄ domain, explicit both ways
        └── repositories/             account, journal, balance

src/test/
├── unit/    integration/    fixtures/
```

`shared/kernel` holds concepts any context could use — money, currency, rate.
`modules/ledger/domain` holds concepts that only exist in a ledger — account,
posting, entry. Dependencies always point inward: `infrastructure` knows
`domain`, never the reverse.

<!-- Pending to update: application/, iam/, fx/, reconciliation/,
     infra/terraform/, web/ -->

---

## Testing

```bash
yarn test:unit          # pure domain, no IO
yarn test:integration   # real Postgres; requires `make up && make migrate`
yarn test:arch          # dependency-cruiser: layering rules
yarn test:dead-code     # knip: unused files, exports, dependencies
```

Unit tests cover the domain in isolation. Integration tests exist to verify
what a unit test structurally cannot: that the database rejects what it should,
that a rollback leaves no trace, and that connections return to the pool on
failure. They run against a dedicated database recreated from the real
migration on every run, single-threaded with truncation between specs.

The last two commands are tests of the codebase rather than of its behaviour.
`test:arch` protects the design — it fails if the domain imports the framework,
persistence, or a row type. `test:dead-code` fails on files, exports or
dependencies nothing reaches.

<!-- Pending to update: concurrency, e2e -->

---

## AI usage

See [AI_USAGE.md](AI_USAGE.md).

<!-- Pending to update: error matrix, caching strategy, deployment,
     trade-offs and deliberate scope cuts -->
