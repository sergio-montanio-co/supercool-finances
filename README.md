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
yarn keys                  # RSA keypair for signing and verifying tokens

yarn test:unit             # pure domain, no IO, no Docker needed

make up                    # Postgres 16, waits for healthcheck
make migrate               # schema, triggers and constraints
make seed                  # a small demo book: 8 accounts, 6 movements
yarn test:integration      # real database

yarn start:dev             # the API on http://localhost:3000

yarn test:arch             # the domain may not import the framework
yarn test:dead-code        # unused files, exports and dependencies
```

The domain suite runs without a database at all. That separation is the point
of the hexagonal boundary, not an accident.

<!-- Pending to update: make demo -->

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
correct: their net cross-currency imbalance *is* the bank's FX position. After
this entry the desk holds 100 USD and is short 1,700 MXN; revaluing that
position against the market is where an FX gain or loss comes from.

Clearing accounts are modelled as **liabilities, not assets**. They record what
the desk is holding on each side of an exchange, not cash the bank owns — the
cash never moved, it is still in settlement.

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

## Use cases

Commands live in `application/commands`, queries in `application/queries`.
They are plain classes with constructor-injected ports: no decorators, no
framework imports, so they can be exercised without booting anything.

| Command | What it does |
|---|---|
| `PostTransfer` | Moves an amount between two accounts in one currency |
| `RequestQuote` | Issues a rate the bank commits to for a bounded window |
| `PostFxTransfer` | Moves value across currencies: one entry, four postings, two balanced blocks |
| `PostCashMovement` | Deposits and withdrawals — the same movement mirrored, so they share a handler |
| `ReverseEntry` | Records the opposite of an entry; the original is never touched |

Every command follows the same order inside its transaction, and the order is
the design:

```
1. claim the idempotency key   concurrent duplicates serialise here, before
                               any work is done
2. build the entry             pure; a malformed request fails before a single
                               row is touched
3. lock the balances           in the deterministic order the entry itself
                               provides, so cross transfers cannot deadlock
4. plan                        every "may this money move" rule, on values
                               that are now locked
5. append, then apply          the entry is the record; the balance is a
                               projection kept in step with it
```

Swapping 3 and 4 would be a check-then-act race: a balance read without holding
its lock can be stale by the time the decision uses it.

Steps 1 and 4 are shared rather than repeated. `runOnce` implements the
idempotency protocol once for every command — including the case that is
otherwise always forgotten, the same key arriving with a different payload.
`planEntry` is a pure domain service that takes the accounts and balances
already read and returns the signed movements, or refuses: frozen account,
wrong currency, insufficient funds. Because it touches no IO, its rules are
covered exhaustively by unit tests that run in milliseconds.

Amounts cross the boundary as decimal **strings**. A JSON number has already
lost precision by the time the handler sees it.

For an FX transfer the received amount is computed from the sent amount and the
rate rather than accepted from the caller: taking both sides from the request
would mean two sources of truth for one number, and the one that disagreed
would be the customer's.

### FX quotes

The rate itself is not taken from the request either. A caller asks for a price,
gets one back with an expiry, and spends it:

```
POST /v1/quotes            { "fromCurrency": "USD", "toCurrency": "MXN" }
  -> { "quoteId": "...", "rate": "17.05000000",
       "expiresAt": "...", "expiresInSeconds": 300 }

POST /v1/transfers/fx      { ..., "quoteId": "...", "toCurrency": "MXN" }
```

Three things follow from that, and they are the reason it is not just a
parameter:

**The customer is charged the number they were shown.** The price is read from
the book at posting time. A client cannot post at a rate the bank never
committed to, and cannot be posted at a rate that moved between the screen and
the confirm button.

**A price is honoured once.** `fx_quotes.consumed_by_entry` records which entry
spent a quote, so the rate an entry was priced at is answerable after the fact
rather than inferred. A second attempt is refused.

**Consumption is part of the transfer.** The quote is spent in the transaction
that writes the entry, so a transfer that rolls back — insufficient funds, a
frozen account — leaves the quote live and usable. A quote is never burned by a
movement that did not happen.

The race is settled by a compare-and-set rather than a lock:

```sql
UPDATE fx_quotes SET consumed_at = $3, consumed_by_entry = $2
 WHERE id = $1 AND consumed_at IS NULL
```

Two transfers can both read the same quote as unconsumed. The second `UPDATE`
blocks on the row, re-evaluates its `WHERE` once the first commits, matches
nothing, and rolls its entry back. The entity's own `assertUsableAt` catches the
ordinary sequential case and gives a clear error; the `WHERE` clause is what
holds when two callers arrive at the same instant. Both are tested, and removing
the `WHERE` clause fails the concurrency spec while leaving the sequential one
green — which is how we know they are covering different things.

Quoting is deliberately **not** idempotent: every call issues a new quote,
because a price is a fresh promise rather than a repeated result. Posting
against a quote is idempotent as usual, and a replayed key returns the stored
response without reading the quote at all — so retrying a successful transfer
never trips over the quote it already spent.

`RateProvider` is a port. The shipped adapter is a fixed table, which is honest
about being a stand-in; a real desk would put a market feed and a spread behind
the same interface without anything above it changing. The window is
`FX_QUOTE_TTL_SECONDS` (default 300).

---

## HTTP API

URI-versioned under `/v1`. Every route requires a bearer token except the demo
token endpoint.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/auth/tokens` | Demo-mode only; stands in for an identity provider |
| `POST` | `/v1/transfers` | Same-currency transfer |
| `POST` | `/v1/quotes` | Request an FX rate, valid for a bounded window |
| `POST` | `/v1/transfers/fx` | Cross-currency transfer, priced by a quote |
| `POST` | `/v1/transfers/reversals` | Reverse an entry. Requires `ledger:reverse` |
| `POST` | `/v1/accounts/:id/deposits` | Deposit |
| `POST` | `/v1/accounts/:id/withdrawals` | Withdrawal |
| `GET` | `/v1/accounts/:id/balance` | Current balance |
| `GET` | `/v1/accounts/:id/statement` | Entries that touched the account |
| `GET` | `/v1/reconciliation` | Does the book still add up? Requires `ledger:audit` |

Demo mode adds two more routes, `POST /v1/auth/tokens` and
`POST /v1/demo/tamper` — see [Demo mode](#demo-mode). Neither exists in a
production deployment.

**Tokens are RS256.** Verification needs only the public key, so a service that
checks tokens never has to hold the power to mint them. The accepted algorithm
is pinned on verification rather than read from the token — accepting whatever
a token declares is how `alg: none` and HS256-with-the-public-key attacks work.

**Every write requires an `Idempotency-Key` header.** The server does not
generate one: a key the client did not choose cannot survive the client
retrying, which is the only case it exists for.

**Reversals are an operator action, not a customer one.** A reversal names an
entry, not an account, so there is nothing for the ownership guard to check —
and a customer disputing a charge is not the same thing as the bank correcting
its own record. It sits behind a `ledger:reverse` scope.

**Ownership is checked before the handler runs.** A route declares which
request fields must belong to the caller (`@OwnedAccounts('fromAccountId')`)
and the guard verifies them against the token subject. A missing account and
someone else's account both answer `403` — distinguishing them would let a
caller enumerate which accounts exist.

**Amounts cross the wire as decimal strings.** A JSON number has already been
through a float by the time the handler sees it.

Unknown properties are rejected rather than stripped: a caller sending a field
we do not understand is a caller we do not understand.

### Errors

Responses follow [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) problem
details, served as `application/problem+json`:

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

The domain throws meaning; one table in `ProblemDetailsFilter` decides how the
web expresses it. Domain code never mentions a status code.

| Domain error | Status | What it means |
|---|---|---|
| `NON_POSITIVE_AMOUNT` | 400 | Amount was zero or negative |
| `INVALID_EXCHANGE_RATE` | 400 | Rate was zero, negative, or too precise |
| `UNSUPPORTED_CURRENCY_PAIR` | 400 | No price is available for that pair |
| `SAME_CURRENCY_QUOTE` | 400 | A currency cannot be quoted against itself |
| `INVALID_ACCOUNT_REFERENCE` | 400 | Account id was blank |
| `UNKNOWN_ACCOUNT` | 404 | No such account |
| `ENTRY_NOT_FOUND` | 404 | No such entry |
| `QUOTE_NOT_FOUND` | 404 | No such quote |
| `ACCOUNT_FROZEN` / `ACCOUNT_CLOSED` | 409 | Account cannot receive postings |
| `ENTRY_ALREADY_REVERSED` | 409 | A reversal already exists |
| `IDEMPOTENT_REQUEST_IN_FLIGHT` | 409 | Same key still executing; retry shortly |
| `QUOTE_EXPIRED` | 409 | The price is no longer honoured; request a new one |
| `QUOTE_ALREADY_USED` | 409 | The quote priced an entry already |
| `INSUFFICIENT_FUNDS` | 422 | Balance would go negative |
| `CURRENCY_MISMATCH` / `CURRENCY_NOT_ACCEPTED` | 422 | Wrong currency for the account |
| `QUOTE_CURRENCY_MISMATCH` | 422 | The quote prices a different pair |
| `SAME_ACCOUNT_TRANSFER` | 422 | Source equals destination |
| `IDEMPOTENCY_CONFLICT` | 422 | Same key, different payload |
| `UNBALANCED_ENTRY`, `LEDGER_INTEGRITY_VIOLATION`, `INVALID_STORED_VALUE` | 500 | An invariant was bypassed — the caller did nothing wrong |

A 5xx carries no `detail`. The trace id is enough to find the request in the
logs, and an internal message is not the client's to read. An unmapped code
defaults to 500 and logs a warning: a gap in our thinking should not be
reported as the caller's mistake.

---

## Persistence

### Migrations

Plain `.sql` files applied by a small runner (`yarn migrate` / `make migrate`)
that records each one in `schema_migrations` with a checksum.

Re-running is safe and reports everything skipped. **Editing a file that has
already been applied aborts the run**, naming the file — a migration that
changed after running means the schema and the file have diverged, and silently
doing nothing is how nobody finds out. A migration that has run is immutable;
corrections are new files, which is the same discipline the ledger imposes on
its own entries.

The runner is shared with the integration suite, so tests can never pass against
a schema development would not produce. See
[ADR-003](docs/adr/20260825-210000-plain-sql-migrations.md) for why not
TypeORM's migration CLI.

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

### Events: a transactional outbox

The event that says an entry was posted is written in the same transaction as
the entry itself. There is no window where money moved and nobody was told, or
where somebody was told and the money did not move — the two commit together or
neither does.

A worker claims due rows with `FOR UPDATE SKIP LOCKED`, so several workers can
run at once: each takes rows the others are not holding rather than queueing
behind them. A failed delivery backs off exponentially and is retried; after
five attempts it is **parked**, not dropped — an event nobody can deliver is an
operational problem to look at, not garbage to discard.

Delivery is therefore **at-least-once**: a consumer can see the same event
twice after a retry and must be idempotent. Exactly-once across a process
boundary is not something a database transaction can give you.

Publishing goes through an `EventPublisher` port; the shipped adapter writes to
the log. Swapping it for SNS or Kafka is a one-line provider change.

Dispatching is a poll, not logical replication. It is the simplest thing that
is correct, and the only mechanism a reviewer has to trust is a `SELECT`.

### Tamper evidence: a hash chain

Each entry stores the hash of its predecessor and its own hash over a canonical
rendering of its content. Two different attacks produce two different failures,
and the verifier reports them separately:

- **`CONTENT_ALTERED`** — a row no longer matches its own hash. Somebody edited
  an entry.
- **`LINK_BROKEN`** — a row no longer matches its predecessor's hash. Somebody
  removed or reordered one.

This survives what the append-only triggers cannot: an attacker with database
access can `ALTER TABLE ... DISABLE TRIGGER` and edit freely, but cannot
recompute every subsequent hash without the whole chain agreeing. The
integration suite does exactly that — disables the triggers, tampers, and
verifies that the chain notices.

#### Known limitation: the chain is a single serialisation point

Appending takes an advisory lock so two entries cannot claim the same
predecessor. Correct, but it means every write in the service serialises on one
lock, which caps throughput regardless of how unrelated two transfers are.

The usual answer is to stop chaining per entry: seal batches asynchronously, or
chain per shard and anchor the shards to each other periodically. That was out
of scope here; the synchronous chain is simpler to demonstrate and the cost is
named rather than hidden.

### Known limitation: reversals and spent funds

A reversal restores balances by posting the opposite of the original entry, so
it is refused when the counterparty no longer holds the funds. That is
defensible for an internal correction and wrong for a dispute: a chargeback is
a correction of the bank's own record and should be allowed to overdraw the
counterparty, leaving a negative balance to chase.

Fixing it properly means reversals bypass the overdraft rule while ordinary
movements do not, which is a policy decision rather than a code change — so it
is named here and covered by a test that documents the current behaviour rather
than left to be discovered.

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
| A customer is charged the rate they were shown | The rate is read from the stored quote at posting time, never from the request | `integration/ledger/quotes.integration.spec.ts` |
| A price is honoured once | `consumed_by_entry` records which entry spent the quote; a second attempt is refused | same |
| …even when two callers arrive together | Consumption is a compare-and-set (`WHERE consumed_at IS NULL`), so exactly one of two racing transfers posts | same |
| A dead price cannot be spent | `assertUsableAt` refuses consumed, expired and wrong-pair quotes in one place, before any balance is read | `unit/ledger/fx-quote.spec.ts` |
| A refused transfer does not burn its quote | Consumption shares the transfer's transaction, so a rollback leaves the quote live | `integration/ledger/quotes.integration.spec.ts` |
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
| A changed migration cannot slip through | `schema_migrations` stores a checksum per file; a file edited after being applied aborts the run instead of being skipped | `integration/migrator.integration.spec.ts` |
| Balances are verifiable | Materialised balance can be recomputed from postings and compared | `integration/ledger/persistence.balances.integration.spec.ts` |
| Nobody is told about money that did not move | The outbox event is written in the entry's transaction, so a rollback takes both | `integration/ledger/outbox.integration.spec.ts` |
| Delivery survives a broken broker | Exponential backoff and retry; parked after five attempts rather than dropped | `integration/ledger/outbox.integration.spec.ts` |
| An event is not published twice | Claimed rows are marked delivered in the same transaction | `integration/ledger/outbox.integration.spec.ts` |
| An edited row is detectable | Each entry hashes its content and its predecessor; the verifier separates an altered entry from a removed one | `integration/ledger/hash-chain.integration.spec.ts` |
| Even with the triggers disabled | The suite disables the append-only triggers, tampers, and the chain still reports the break | `integration/ledger/hash-chain.integration.spec.ts` |
| The book can be proved sound on demand | Trial balance per currency, materialised versus recomputed balances, and the hash chain, in one transaction | `integration/ledger/reconciliation.integration.spec.ts` |
| A balance edited without a posting is caught | Every balance is recomputed from its postings and compared | `integration/ledger/reconciliation.integration.spec.ts` |
| The SQL and the domain agree on account types | A test asserts the reconciliation query's normal-side expression matches `Account.normalBalance` | `integration/ledger/reconciliation.integration.spec.ts` |
| The whole book is not customer-readable | The reconciliation endpoint requires a `ledger:audit` scope no customer token carries | `e2e/reconciliation.e2e-spec.ts` |

| No overdraft under contention | Balances are locked before they are read, so the decision to allow a movement is made on a value nobody else can change | `integration/ledger/transfer.concurrency.integration.spec.ts` |
| No lost updates | 50 concurrent transfers each apply exactly once | same |
| An entry is reversed at most once | Checked in the handler before any balance is read, so an ordinary second attempt gets a clear answer; a partial unique index on `reversal_of` catches two callers racing | `integration/ledger/use-cases.integration.spec.ts` |
| Rejected attempts leave nothing behind | 150 racing callers against 100.00 of funds: exactly 100 succeed, 50 are refused, and no partial entry survives | same |
| The whole book balances after concurrent writes | Global trial balance per currency is zero once the dust settles | same |
| A retry never moves money twice | The second call returns the first call's entry id from the stored result | same |
| Every movement rule is covered | `planEntry` is pure, so frozen accounts, currency mismatches and overdrafts are exhaustively unit tested | `unit/ledger/posting.service.spec.ts` |

| Nobody moves someone else's money | Ownership guard resolves the accounts named by the route and compares them to the token subject before the handler runs | `e2e/authorization.e2e-spec.ts` |
| Routes that name no account are not left open | A reversal identifies an entry, so ownership cannot apply; it requires a `ledger:reverse` scope instead | `e2e/authorization.e2e-spec.ts` |
| Tokens cannot be forged with a public key | RS256 with the algorithm pinned on verification, plus issuer and audience checks | `e2e/authentication.e2e-spec.ts` |
| Unknown input is rejected, not ignored | `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`; amounts are decimal strings, never numbers | `e2e/validation.e2e-spec.ts` |
| One caller cannot exhaust the service | Rate limiting tracked by token subject when authenticated, by IP otherwise | `e2e/rate-limit.e2e-spec.ts` |
| Failures never leak internals | RFC 9457 problem details; 5xx responses carry a trace id and nothing else | `e2e/errors.e2e-spec.ts` |

### Reconciliation

`GET /v1/reconciliation` answers one question: does the book still add up? Three
independent checks, because they fail for different reasons.

**Trial balance.** Across every posting, per currency, debits must equal
credits. Catches anything that wrote a leg without its counterpart.

**Materialised versus recomputed.** Every account balance is recomputed from
its postings and compared to the stored one. Catches a balance edited without a
matching movement — the fraud a stored balance invites and a derived one does
not.

**Hash chain.** Every entry is rehashed and relinked, separating an altered
entry from a removed one.

One edit usually trips more than one check, and that redundancy is the point: a
book that fails three ways is easier to trust than one that fails none because
only one thing was ever looked at.

All four reads run in a single transaction, so the report describes one
consistent moment rather than four slightly different ones.

The FX position is **reported, never flagged**. Clearing accounts holding
dollars and short pesos is what a currency desk is; treating an open position
as a break would make the report cry wolf on every exchange.

The endpoint sits behind a `ledger:audit` scope. It exposes the whole book, so
no customer token reaches it.

#### Known duplication: the normal-balance rule

The aggregation runs in the database, so the rule that decides which side an
account increases on is restated in SQL alongside the domain's
`normalBalanceOf`. Two copies of one rule is a real risk, and rather than
pretend otherwise there is a test that asserts the SQL expression and the domain
agree for every account type. Removing the duplication would mean pulling every
posting into the process to aggregate it, which trades a tested duplication for
an untenable query.

---

## Demo mode

`DEMO_MODE` exists so the reconciliation report can be **shown** catching a
corrupted ledger rather than merely asserted to. It is never on in production —
the environment schema refuses to boot with `DEMO_MODE=true` under
`NODE_ENV=production`.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/v1/auth/tokens` | Stands in for an identity provider |
| `POST` | `/v1/demo/tamper` | Corrupts the ledger on purpose. Requires `ledger:audit` |

### `POST /v1/demo/tamper`

Writes damage that no application code path can write, so that
`GET /v1/reconciliation` has something to find. The body names what to break:

| `kind` | `target` | What it does |
|---|---|---|
| `EDIT_BALANCE` | account id | Adds `50.00` to the stored balance with no posting behind it |
| `EDIT_POSTING` | entry id | Raises one leg of the entry by `50.00` |
| `DELETE_ENTRY` | entry id | Removes the entry, its postings, outbox events and idempotency records |

The response says what was broken, in words, so the report is read against a
stated expectation rather than a guess:

```json
{
  "kind": "EDIT_BALANCE",
  "target": "customer:sergio:USD",
  "note": "Added 50.00 USD to the stored balance of customer:sergio:USD without a posting to justify it. ..."
}
```

**The three kinds do not cost the same, and that is the interesting part.**
`account_balances` is a derived cache with no append-only trigger, so
`EDIT_BALANCE` is one `UPDATE` — anyone who can write to the database can do
it, and the hash chain never notices because nothing in the journal moved. Only
the recomputed-versus-stored check sees it. `EDIT_POSTING` and `DELETE_ENTRY`
have to `ALTER TABLE ... DISABLE TRIGGER` first, which is table-owner
privilege, and they trip several checks at once. The journal is defended; the
cache derived from it is not; reconciliation is what notices when the two stop
agreeing.

The triggers are put back in a `finally` block. Leaving the journal unprotected
because a demo request failed would be a worse bug than the one the endpoint
exists to demonstrate.

It is also the one place outside `infrastructure/persistence/` that writes SQL,
and deliberately so: it takes the `DataSource` by token rather than going
through the unit of work, because there is no use case for corrupting a ledger.
Every write path the application owns refuses to do this, which is the point.

### Three gates, not one

1. **The route does not exist when demo mode is off.** `LedgerModule.register()`
   adds the controller to the module graph only when `DEMO_MODE` is on, so with
   it off the router answers `404` — the handler is absent, not merely
   unwilling. A route that exists and refuses is still a route: it appears in
   the OpenAPI document and is one misconfigured guard away from working.
2. **It requires the `ledger:audit` scope**, enforced by `ScopesGuard`. A
   customer token gets `403`.
3. **Every call is logged at warn level** with the calling subject, the kind and
   the target — before the work, so an attempt that fails validation or names an
   unknown target is on the record too.

`src/test/e2e/demo-tamper.e2e-spec.ts` covers the scope gate and each kind
against the report; the `404`-when-off case needs its own module registry and so
lives in `demo-tamper-disabled.e2e-spec.ts`.

**This never ships enabled.** It is a demonstration aid: it exists to prove the
reconciliation report works, and deleting it deletes files rather than editing
them.

---

## Project structure

```
migrations/
└── 001_initial_schema.sql            tables, triggers, constraints

src/
├── shared/
│   ├── config/                       typed, validated at boot
│   ├── database/                     migration runner
│   ├── http/                         problem details, request correlation
│   └── kernel/                       generic financial primitives
│   ├── decimal.ts                    parsing, formatting, half-even division
│   ├── domain-error.ts               error base with stable machine code
│   ├── currency.ts                   ISO currency + decimal exponent
│       ├── money.ts                   exact amounts over bigint
│       ├── exchange-rate.ts           directed rate, fixed scale
│       └── ports/                     clock, id generator
│
├── modules/iam/                      identity: RS256 tokens, auth guard
└── modules/ledger/
    ├── application/                  use cases — plain classes, no framework
    │   ├── idempotency.ts            runOnce: the protocol every command shares
    │   ├── commands/                 transfer, fx-transfer, cash-movement,
    │   │                             request-quote, reverse-entry
    │   └── queries/                  balance, statement
    │
    ├── domain/                       the accounting context — pure TypeScript
    │   ├── value-objects/direction.ts
    │   ├── entities/                 posting, account, journal-entry, fx-quote
    │   ├── services/
    │   │   ├── double-entry.validator.ts   THE INVARIANT
    │   │   ├── posting.service.ts          may this money move?
    │   │   ├── hash-chain.ts               tamper evidence
    │   │   └── reconciliation.ts           does the book add up?
    │   ├── ports/                    account, journal, balance, idempotency,
    │   │                             quote, rate-provider, unit-of-work
    │   └── errors/                   domain errors with stable codes
    │
    ├── infrastructure/http/          controllers, DTOs, ownership guard
    ├── infrastructure/outbox/        worker, dispatcher, publisher adapter
    ├── infrastructure/pricing/       rate provider adapter — a fixed table
    └── infrastructure/persistence/   adapters — the only place SQL lives
    │                                 (bar the demo tamper route, on purpose)
        ├── unit-of-work.postgres.ts  transaction boundary
        ├── idempotency.store.ts      claim / complete / replay / conflict
        ├── mappers/                  row ⇄ domain, explicit both ways
        └── repositories/             account, journal, balance, quote

src/test/
├── fixtures/       pure builders, shared by every suite
├── unit/           domain, no IO
├── integration/    real Postgres, real repositories
│   └── helpers/    database setup, assertions, seeding
└── e2e/            the assembled app over supertest
    └── helpers/    app bootstrap, ledger seeding
```

`shared/kernel` holds concepts any context could use — money, currency, rate.
`modules/ledger/domain` holds concepts that only exist in a ledger — account,
posting, entry. Dependencies always point inward: `infrastructure` and
`application` know `domain`, never the reverse.

<!-- Pending to update: infra/terraform/, web/ -->

---

## Testing

```bash
yarn test:unit          # pure domain, no IO
yarn test:integration   # real Postgres; requires `make up && make migrate`
yarn test:concurrency   # the racing subset of the integration suite, on its own
yarn test:e2e           # the real HTTP surface over supertest
yarn test:arch          # dependency-cruiser: layering rules
yarn test:dead-code     # knip: unused files, exports, dependencies
```

Unit tests cover the domain in isolation. Integration tests exist to verify
what a unit test structurally cannot: that the database rejects what it should,
that a rollback leaves no trace, and that connections return to the pool on
failure. They run against a dedicated database recreated from the real
migration on every run, single-threaded with truncation between specs.

The e2e suite drives the assembled application: every module, guard, filter
and middleware `main.ts` wires. The only substitution is the connection, so a
run can never reach the development database. It is where the error contract is
verified — that a failure is `application/problem+json`, that its `traceId`
matches the response header, and that a 5xx says nothing else.

The concurrency suite is the one the locking strategy exists for. It runs real
overlapping transactions against real rows with a pool of 25 connections — with
a pool of one it would pass without proving anything — and asserts that no
balance goes negative, no update is lost, and the trial balance still nets to
zero afterwards.

The last two commands are tests of the codebase rather than of its behaviour.
`test:arch` protects the design — it fails if the domain imports the framework,
persistence, or a row type. `test:dead-code` fails on files, exports or
dependencies nothing reaches.

---

## AI usage

See [AI_USAGE.md](AI_USAGE.md).

<!-- Pending to update: caching strategy, deployment,
     trade-offs and deliberate scope cuts -->
