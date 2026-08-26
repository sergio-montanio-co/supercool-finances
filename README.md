# SuperCool Ledger

A multi-currency ledger built on immutable double-entry accounting. Every
movement is a balanced journal entry that is never modified or deleted, and a
balance is not a field that gets updated — it is the sum of its postings. The
whole book can be recomputed and checked at any time, and there is an endpoint
that does exactly that.

NestJS · TypeScript · PostgreSQL 16 · React · Terraform for ECS Fargate.

---

## Run it

Needs Node 20+ and Docker.

```bash
yarn install
cd web && yarn install && cd ..

make demo    # everything, from nothing
make test    # everything, verified
```

`make demo` writes `.env` from the example if there is none, generates the
signing keypair, rebuilds and seeds the database, then runs the API on `:3000`
and the UI on `:5173` together. Ctrl-C stops both. It is destructive — that is
what "from nothing" means.

`make test` runs the typecheck, the architecture and dead-code gates and every
suite including the frontend's, starting the database itself. `make help` lists
the rest.

---

## Why one service

The brief suggests microservices. A ledger is a consistency boundary: the
double-entry invariant has to hold atomically across every account an entry
touches. Splitting that across services means distributed transactions or
compensating sagas, and a saga leaves an interval where the books do not
balance. In accounting that is not a transient state, it is a wrong book.

So the boundary is the ledger as a whole, with hard internal module boundaries
so a future split has its seam already cut. `shared/kernel/` and
`modules/*/domain/` are plain TypeScript — no framework, no ORM, no HTTP. The
domain declares ports and `infrastructure/` implements them; `make test-arch`
fails the build if the domain reaches for the framework, for persistence, or for
a row type, so this is checked rather than claimed.

TypeORM handles pooling and transactions only. There are no ORM entities and
every query is explicit parameterised SQL, because in a ledger the queries are
the interesting part.

[ADR-001 modular monolith](docs/adr/20260822-192512-modular-monolith.md) ·
[ADR-002 pessimistic locking](docs/adr/20260825-132054-pessimistic-locking.md) ·
[ADR-003 plain SQL migrations](docs/adr/20260825-172241-plain-sql-migrations.md) ·
[ADR-004 ECS Fargate](docs/adr/20260826-083102-ecs-fargate-deployment.md)

---

## The model

A deposit gives the bank an asset (cash) and a debt (it owes the customer), so
**increasing a customer balance is a credit**. Assets and expenses increase on
the debit side; liabilities, equity and revenue on the credit side. That whole
rule is one method — `Account.signedDelta()` — so persistence never learns what
a debit is. It adds signed numbers.

**Entries balance per currency, not in total:**

```
for every currency c in the entry:  Σ debits(c) === Σ credits(c)
```

Adding 100 USD to 1,700 MXN means nothing. An exchange is one entry with four
postings and two independently balanced blocks:

```
ENTRY · FX_TRANSFER · USD/MXN 17.05000000

  DEBIT    customer:sergio:USD          100.00      liability ↓
  CREDIT   system:fx_clearing:USD       100.00      USD block balances

  DEBIT    system:fx_clearing:MXN     1,705.00
  CREDIT   customer:sergio:MXN        1,705.00      MXN block balances
```

The clearing accounts do not cancel, and that is correct: their net
cross-currency imbalance *is* the bank's FX position — after this entry the desk
holds 100 USD and is short 1,705 MXN. They are liabilities, not assets: they
record what the desk holds on each side of an exchange, not cash the bank owns.
The cash never moved.

Debiting 100 USD and crediting 100 MXN is rejected even though the numbers
match — twice, in the domain before the object exists and again in Postgres at
`COMMIT`.

Four rules the rest of the code leans on:

- **Posting amounts are always positive.** Direction carries the sign, so a −100
  debit and a 100 credit cannot balance by accident.
- **History is never rewritten.** A correction is a new reversal entry.
- **Creating is not rehydrating.** `open()` applies creation rules, `rehydrate()`
  restores stored state and re-checks the invariant, so a closed account does not
  come back active.
- **Stored values are parsed, not cast.** A row written around the model fails
  loudly instead of becoming an entity in an impossible state.

Money is `bigint` minor units behind a `Money` type, crossing every boundary as
a decimal **string** — a JSON number has already been through a float by the
time a handler sees it. `Currency` carries its own exponent (USD 2, JPY 0), so
nothing assumes ×100. Rounding is half-even.

---

## How a write happens

Commands are plain classes with constructor-injected ports. Every one follows
the same order inside its transaction, and the order is the design:

```
1. claim the idempotency key   duplicates serialise here, before any work
2. build the entry             pure; a bad request fails before a row is touched
3. lock the balances           in the order the entry provides, so crossing
                               transfers cannot deadlock
4. plan                        every "may this money move" rule, on locked values
5. append, then apply          the entry is the record, the balance a projection
```

Swapping 3 and 4 would be a check-then-act race: a balance read without holding
its lock can be stale by the time the decision uses it.

Steps 1 and 4 are shared rather than repeated. `runOnce` implements the
idempotency protocol for every command, including the case usually forgotten —
the same key with a different payload. `planEntry` is a pure function over the
accounts and balances already read; it returns signed movements or refuses
(frozen account, wrong currency, insufficient funds), and being IO-free its
rules are unit-tested exhaustively in milliseconds.

| Command | What it does |
|---|---|
| `PostTransfer` | Moves an amount between two accounts in one currency |
| `RequestQuote` | Issues a rate the bank commits to for a bounded window |
| `PostFxTransfer` | Moves value across currencies, priced by a quote |
| `PostCashMovement` | Deposits and withdrawals — one handler, mirrored |
| `ReverseEntry` | Posts the opposite of an entry; the original is untouched |

### FX quotes

Neither the received amount nor the rate comes from the request. The caller asks
for a price, gets one with an expiry, and spends it:

```
POST /v1/quotes       { fromCurrency, toCurrency }
   → { quoteId, rate, expiresAt, expiresInSeconds }
POST /v1/transfers/fx { ..., quoteId }
```

The customer is charged the number they were shown, because the price is read
from the book at posting time. It is honoured once —
`fx_quotes.consumed_by_entry` records which entry spent it, so the rate an entry
was priced at is answerable afterwards rather than inferred. And consumption
happens inside the transfer's transaction, so a transfer that rolls back on
insufficient funds leaves the quote live.

Two callers racing for one quote are settled by a compare-and-set, not a lock:

```sql
UPDATE fx_quotes SET consumed_at = $3, consumed_by_entry = $2
 WHERE id = $1 AND consumed_at IS NULL
```

Both read it as unconsumed; the second `UPDATE` blocks on the row, re-evaluates
its `WHERE` once the first commits, matches nothing, and rolls its entry back.
The entity's `assertUsableAt` catches the ordinary sequential case with a clear
error. Removing the `WHERE` fails the concurrency spec and leaves the sequential
one green, which is how we know the two guards cover different things.

Quoting is deliberately not idempotent — each call is a fresh promise. Posting
against a quote is idempotent as usual, and a replay returns the stored response
without reading the quote at all. `RateProvider` is a port; the shipped adapter
is a fixed table.

---

## HTTP API

URI-versioned under `/v1`. Every route needs a bearer token.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/quotes` | Request an FX rate, valid for a bounded window |
| `POST` | `/v1/transfers` | Same-currency transfer |
| `POST` | `/v1/transfers/fx` | Cross-currency transfer, priced by a quote |
| `POST` | `/v1/transfers/reversals` | Reverse an entry. Needs `ledger:reverse` |
| `POST` | `/v1/accounts/:id/deposits` | Deposit |
| `POST` | `/v1/accounts/:id/withdrawals` | Withdrawal |
| `GET` | `/v1/accounts/:id/balance` | Current balance |
| `GET` | `/v1/accounts/:id/statement` | Postings against the account |
| `GET` | `/v1/reconciliation` | Does the book add up? Needs `ledger:audit` |

Demo mode adds `POST /v1/auth/tokens` and `POST /v1/demo/tamper`; neither exists
in production. Full schemas in [docs/openapi.json](docs/openapi.json), or Swagger
UI at `/docs` outside production — a production deployment exposes no schema, no
examples and no "try it out" button.

**Tokens are RS256**, so verifying does not require the power to mint, and the
algorithm is pinned on verification rather than read from the token — which is
what `alg: none` attacks rely on.

**Every write requires an `Idempotency-Key`.** The server does not generate one:
a key the client did not choose cannot survive the client retrying.

**Ownership is checked before the handler runs.** A route declares which fields
must belong to the caller (`@OwnedAccounts('fromAccountId')`). A missing account
and someone else's both answer `403`; telling them apart would let a caller
enumerate the bank one id at a time. Reversals name an entry rather than an
account, so they sit behind `ledger:reverse` instead — a customer disputing a
charge is not the bank correcting its own record.

Unknown properties are rejected rather than stripped.

### Errors

[RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem details as
`application/problem+json`. The domain throws meaning; one table in
`ProblemDetailsFilter` decides how the web expresses it, so domain code never
mentions a status code.

```json
{
  "type": "/errors/insufficient-funds",
  "title": "Insufficient funds",
  "status": 422,
  "detail": "Account customer:sergio:USD has 10.00 available and cannot fund 25.00",
  "instance": "/v1/transfers",
  "traceId": "3f9c1e2a-..."
}
```

| Status | Codes |
|---|---|
| 400 | `NON_POSITIVE_AMOUNT`, `INVALID_EXCHANGE_RATE`, `INVALID_ACCOUNT_REFERENCE`, `UNSUPPORTED_CURRENCY_PAIR`, `SAME_CURRENCY_QUOTE` |
| 404 | `UNKNOWN_ACCOUNT`, `ENTRY_NOT_FOUND`, `QUOTE_NOT_FOUND` |
| 409 | `ACCOUNT_FROZEN`, `ACCOUNT_CLOSED`, `ENTRY_ALREADY_REVERSED`, `IDEMPOTENT_REQUEST_IN_FLIGHT`, `QUOTE_EXPIRED`, `QUOTE_ALREADY_USED` |
| 422 | `INSUFFICIENT_FUNDS`, `CURRENCY_MISMATCH`, `CURRENCY_NOT_ACCEPTED`, `QUOTE_CURRENCY_MISMATCH`, `SAME_ACCOUNT_TRANSFER`, `IDEMPOTENCY_CONFLICT` |
| 500 | `UNBALANCED_ENTRY`, `LEDGER_INTEGRITY_VIOLATION`, `INVALID_STORED_VALUE` — an invariant was bypassed; the caller did nothing wrong |

A 5xx carries no `detail`, only the trace id. An unmapped code defaults to 500
and logs a warning, so a gap in our thinking is not reported as the caller's
mistake.

---

## What Postgres enforces

The database is the last line, not the only one. A
`DEFERRABLE INITIALLY DEFERRED` constraint trigger re-checks per-currency
balance at `COMMIT`, once every posting is in: **Postgres rejects an unbalanced
entry even if the application is bypassed and someone writes from `psql`.**
Alongside it, `BEFORE UPDATE OR DELETE` triggers make `journal_entries` and
`postings` append-only, `CHECK (amount_minor > 0)` mirrors the positive-amount
rule, and a partial unique index on `reversal_of` means an entry is reversed at
most once.

**Locking.** Balances are read with `ORDER BY account_id ... FOR UPDATE`. The
`ORDER BY` is the whole strategy: if A→B locked A then B while B→A locked B then
A, both would wait forever. Same order every time makes deadlock impossible by
construction rather than unlikely. Isolation is `READ COMMITTED`, stated
explicitly — correctness comes from the row locks, so `SERIALIZABLE` would add
retries without adding a guarantee we use.

**Unit of work.** Repositories take a `QueryRunner` and only exist inside
`withTransaction(...)`, so the entry, the balances and the idempotency record
share one transaction by construction rather than by discipline.

**Idempotency.** `INSERT ... ON CONFLICT DO NOTHING RETURNING key`, then the
work, then `complete()`, all in the same transaction. Two properties fall out of
that placement: a second request with the same key blocks on the conflicting
insert until the first settles, so Postgres serialises the race for free; and if
the first rolls back the claim disappears with it, so the retry executes for
real. Completing outside the transaction would allow the opposite — a record
marked `COMPLETED` for an entry that rolled back, answering a customer's retry
with success for money that never moved.

**Migrations.** Plain `.sql` applied by a small runner that records each file in
`schema_migrations` with a checksum. Re-running is safe; **editing a file that
already ran aborts the run** and names it. The runner is shared with the
integration suite, so tests cannot pass against a schema development would not
produce.

**Driver errors are translated where they are understood.** `SQLSTATE 23514`
covers every `CHECK`, so the repository tells them apart by constraint name. The
deferred balance trigger is deliberately not in that map: it fires at `COMMIT`,
and the domain refuses to build an unbalanced entry, so a database that still
rejects one means the model was bypassed. That is a `LedgerIntegrityError` — a
5xx and a page, not a message for a customer.

**Outbox.** The event saying an entry was posted is written in the entry's own
transaction, so there is no window where money moved and nobody was told. A
worker claims due rows with `FOR UPDATE SKIP LOCKED`; failed delivery backs off
exponentially and is **parked** after five attempts rather than dropped.
Delivery is at-least-once and consumers must be idempotent — exactly-once across
a process boundary is not something a transaction can give you.

**Hash chain.** Each entry stores its predecessor's hash and its own hash over a
canonical rendering of its content, and the verifier separates `CONTENT_ALTERED`
(a row no longer matches its own hash) from `LINK_BROKEN` (it no longer matches
its predecessor's). This survives what the triggers cannot: someone with
database access can `ALTER TABLE ... DISABLE TRIGGER` and edit freely, but
cannot recompute every subsequent hash and have the chain agree. The integration
suite does exactly that.

---

## Reconciliation

`GET /v1/reconciliation` answers one question: does the book still add up? Three
independent checks, because they fail for different reasons — a **trial balance**
per currency across every posting, **materialised versus recomputed** balances,
and the **hash chain**. One edit usually trips more than one, and that redundancy
is the point. All reads run in a single transaction, so the report describes one
consistent moment rather than three slightly different ones.

The FX position is reported, never flagged: clearing accounts long dollars and
short pesos is what a currency desk is. The endpoint needs `ledger:audit`, so no
customer token reaches it.

One duplication worth naming: the aggregation runs in SQL, so the rule deciding
which side an account increases on exists twice, in `normalBalanceOf` and in the
query. There is a test asserting the two agree for every account type.

**Demo mode** exists so the report can be *shown* catching a corrupted ledger
rather than asserted to; the environment schema refuses to boot with it on under
`NODE_ENV=production`. `POST /v1/demo/tamper` writes damage no application path
can write — `EDIT_BALANCE`, `EDIT_POSTING`, `DELETE_ENTRY` — and says in words
what it broke, so the report is read against a stated expectation.

The three do not cost the same, which is the interesting part. `EDIT_BALANCE` is
one `UPDATE`, because `account_balances` is a derived cache with no append-only
trigger: the hash chain never notices and only the recomputed check sees it. The
other two need `ALTER TABLE ... DISABLE TRIGGER`, which is table-owner
privilege, and trip several checks at once. The journal is defended; the cache
derived from it is not; reconciliation is what notices when they disagree.

With demo mode off the controller is never added to the module graph, so the
router answers `404` rather than refusing. Every call is logged at warn level
with subject, kind and target before the work, and triggers are restored in a
`finally`.

---

## Where it runs

One ECS Fargate service behind an ALB, one RDS PostgreSQL instance, and **no NAT
gateway** — the tasks sit in private subnets with no default route and reach
ECR, CloudWatch Logs and Secrets Manager over VPC endpoints, which makes
`infra/terraform/endpoints.tf` the complete list of what a compromised container
could talk to.

Terraform creates secrets as empty containers and never a version of them, so no
signing key and no connection string is written to state. RDS generates and
rotates its own master password. Migrations run as a one-off task to completion
before the service is updated. `terraform plan` reads the account and changes
nothing. See [infra/terraform/README.md](infra/terraform/README.md).

**Caching:** the API caches nothing, deliberately. `account_balances` is already
the cache — a projection of the postings — and it earns that by being written in
the same transaction as the entry that moves it, so it cannot lag the journal.
Another copy in Redis could. The frontend does cache, asymmetrically: balances
never go stale, the statement holds 30s because entries are append-only,
reconciliation is a proof and is never cached, quotes never at all.

---

## Testing

```bash
make test               # everything below, stopping at the first failure
make test-unit          # domain only, no IO
make test-integration   # real Postgres, concurrency suite included
make test-e2e           # the assembled app over supertest
make test-web           # the frontend: types, lint, suite
make test-arch          # layering rules, dependency-cruiser
make test-dead-code     # unused files, exports, dependencies, knip
```

Integration tests exist to verify what a unit test structurally cannot: that the
database rejects what it should, that a rollback leaves no trace, that
connections return to the pool on failure. They run against a dedicated database
recreated from the real migrations every run. The e2e suite drives the assembled
application — every module, guard, filter and middleware `main.ts` wires — with
the connection as the only substitution.

The concurrency suite is the one the locking strategy exists for: real
overlapping transactions with a pool of 25 connections, because with a pool of
one it would pass without proving anything. 150 racing callers against 100.00 of
funds — exactly 100 succeed, 50 are refused, no partial entry survives, and the
trial balance still nets to zero.

| Claim | Test |
|---|---|
| Books balance per currency, even from `psql` | `integration/ledger/persistence.invariants.integration.spec.ts` |
| No overdraft, no lost updates under contention | `integration/ledger/transfer.concurrency.integration.spec.ts` |
| A retry never moves money twice | `integration/ledger/persistence.idempotency.integration.spec.ts` |
| A price is honoured once, even in a race | `integration/ledger/quotes.integration.spec.ts` |
| An edited or removed row is detectable | `integration/ledger/hash-chain.integration.spec.ts` |
| The book can be proved sound on demand | `integration/ledger/reconciliation.integration.spec.ts` |
| A changed migration cannot slip through | `integration/migrator.integration.spec.ts` |
| Nobody moves someone else's money | `e2e/authorization.e2e-spec.ts` |
| Failures never leak internals | `e2e/errors.e2e-spec.ts` |
| No cent drift, correct precision per currency | `unit/money.spec.ts` |

---

## Layout

```
src/shared/kernel/      money, currency, exchange rate — pure, no framework
src/shared/config/      typed environment, validated at boot
src/modules/iam/        RS256 tokens, auth and scope guards
src/modules/ledger/
  domain/               entities, ports, errors, the invariant
  application/          use cases, plain classes
  infrastructure/       http, persistence, outbox, pricing — the adapters
src/test/               unit, integration, e2e

migrations/             plain SQL, applied by src/migrate.ts
web/                    the demo frontend (web/README.md)
infra/terraform/        ECS Fargate, RDS, ALB, VPC (infra/terraform/README.md)
docs/adr/               the decisions and what they cost
```

Dependencies point inward: `infrastructure` and `application` know `domain`,
never the reverse.

---

## Trade-offs and limits

Decisions, not oversights — except the first one, which is a shortcut I took to
ship on time and would not take again.

### The repo should be a monorepo, and is not

`web/` is a standalone package sitting inside this repository: its own
`package.json`, its own lockfile, no workspace wiring. That was the fastest way
to get a frontend in front of the API over a weekend, and it is the wrong shape
for a project with two deployables that share a contract.

The cost is not theoretical. It broke two gates during this build:

- The root `tsconfig.json` had no `include`, so `tsc -p tsconfig.json` walked
  into `web/` and produced a couple of hundred errors about JSX and unresolved
  paths. The repo looked like one project to a tool that had never been told
  otherwise.
- `knip` reported 58 "unlisted dependencies" — every package `web/`'s tests
  import — because it resolved them against the root `package.json`. The fix was
  to declare both workspaces, which is the monorepo shape arriving through the
  back door, one tool at a time.

Both are patched now, and there is more the patches do not reach. Four lockfiles
are tracked (`yarn.lock` and `package-lock.json`, at the root and again in
`web/`), which is two package managers declared twice. `web/src/lib/api/types.ts`
restates the API contract by hand, and `web/src/lib/directory.ts` restates the
seeded accounts — both can drift from the backend without anything failing,
which for a money contract is the worst kind of duplication. There are two
ESLint configs and two test runners with no shared task graph, so `make test`
shells into a subdirectory rather than running one.

With more time: one package manager, real workspaces, a shared package holding
the contract — or types generated from `docs/openapi.json`, which already exists
— and a single task runner so a change to the ledger's DTOs fails the
frontend's build immediately instead of at runtime in a demo.

### Everything else

- **The hash chain serialises every write.** One advisory lock gives the chain a
  single ordered tail, which caps throughput however unrelated two transfers
  are. The answer is to stop chaining per entry — seal batches, or chain per
  shard and anchor periodically.
- **Clearing and settlement accounts are hot.** They take part in every
  exchange, so their balance rows are contended. Correct, not fast; at volume
  they would be split into per-shard sub-accounts.
- **Reversals are refused when the counterparty has spent the money**, because
  posting one would take their balance negative. Right for an internal
  correction, wrong for a chargeback. That is a policy decision, and a test
  documents the current behaviour.
- **The statement cursor is a bare timestamp**, so two entries in the same
  millisecond at a page boundary would drop a line. The fix is a keyset cursor
  on `(occurred_at, id)`.
- **The migration runner takes no lock.** Deploys run migrations as one task to
  completion, which keeps two runners apart by convention rather than by code. A
  `pg_advisory_lock` would make it the latter.
- **A transfer response reports the destination's balance**, which is what lets
  the UI show both sides move. In production that is a leak, and the response
  would be trimmed to the caller's own legs.
- **No "list accounts" endpoint**, because account discovery is not something a
  customer token should do. The frontend ships the seeded directory instead.
- **The FX rate provider is a fixed table**, behind a port a market feed would
  replace without anything above it changing.
- **The outbox publisher logs.** Delivery, retry, backoff and parking are real
  and tested; the adapter on the end is a one-class swap.
- **No CI/CD pipeline.** Build and push are documented commands; what they
  deploy into is what ADR-004 is for.
- **Not attempted:** multi-region, rate limiting shared between tasks (it is
  per-process), a real identity provider, statement export.

---

## AI usage

Every prompt and response is in
[docs/home-assesment/ai-sessions.md](docs/home-assesment/ai-sessions.md),
appended automatically by a Claude Code hook rather than curated afterwards.
Two kinds of use are in there and they are not the same thing: sessions where I
told the tool what to build, and sessions where I worked a design out in
conversation because ledgers were new to me. Both are recorded.
