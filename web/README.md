# Supercool Finances — web

React demo frontend for the ledger in this repo. Its own `package.json` and
lockfile, no workspace wiring, and it never touches the backend.

## Running it

From the repo root, one command brings up the database, the API and this:

```bash
make demo
```

By hand, with the API already running in demo mode:

```bash
cd web && yarn install && yarn dev     # http://localhost:5173
```

`vite.config.ts` proxies `/v1` to `http://localhost:3000`. The API sends no CORS
headers, so the proxy is the only way the browser reaches it — nothing under
`src/` may use an absolute API URL.

Demo mode matters: `POST /v1/auth/tokens` answers 403 without it, and without a
token there is no app. `make demo` forces it on. The tamper controls need it
too, but `/integrity` keeps its report either way; `VITE_DEMO_MODE=false` in
`web/.env.local` hides them from the start, and a drifted flag corrects itself
from the first 403.

`make reset && make migrate && make seed` puts the book back after the chaos
controls have been used. Nothing in the UI repairs a ledger.

| script | |
| --- | --- |
| `yarn dev` | Vite dev server with the `/v1` proxy |
| `yarn build` | typecheck, then production bundle |
| `yarn test` | Vitest + Testing Library + MSW |
| `yarn lint` / `yarn typecheck` | ESLint · `tsc -b --noEmit` |

## The three identities

No passwords — a real deployment delegates that to an identity provider and
`POST /v1/auth/tokens` stands in for one. The ownership guard compares the
token's subject to the account's owner, so the identity you pick *is* the money
you can move.

| sign in as | holds | good for |
| --- | --- | --- |
| `user-sergio` | `customer:sergio:USD`, `customer:sergio:MXN` | everything, and the only one who can exchange — both legs of an FX transfer must be the caller's |
| `user-maria` | `customer:maria:USD` | the counterparty on a transfer |
| `user-merchant` | `customer:merchant:USD` | receiving a payment |

The bank's own accounts (`system:*`) have no owner and cannot be signed in as.
The API has no route that lists accounts, on purpose, so the seeded directory is
hardcoded in `src/lib/directory.ts` — the only file in the app containing an
account id.

## What it is built to show

**A retry is not a second payment.** `/transfer` sends the identical request
twice under one `Idempotency-Key` and puts both responses side by side: same
entry id, same balances, the second stamped REPLAYED. Then it re-sends that
spent key with the amount changed by a whole unit, and the ledger refuses with
409 rather than replaying — the stored response answers a question this request
is not asking. Both land as answers rather than errors: `src/lib/api/attempt.ts`
carries an expected refusal as a value so it appears beside the response it
contradicts.

The destination card shows no balance until the transfer lands. Reading a
balance is behind the ownership guard and the destination is somebody else's
account — being allowed to send money to an account is not being allowed to read
it. The figure arrives with the transfer's own response, which names every
account the entry touched.

**A price is honoured once.** `/exchange` counts a quote's life down from the
`expiresAt` the API returned rather than from a local tick, so a tab asleep for
ninety seconds comes back reading thirty and not a hundred and twenty. The
preview beside it converts in minor units with BigInt — the same integer
arithmetic and half-even rounding the ledger uses, so preview and receipt agree.
Posting the same quote twice is refused with `QUOTE_ALREADY_USED`, under a fresh
idempotency key so the refusal cannot hide behind a replay.

**A book that can be proved sound.** `/integrity` runs `GET /v1/reconciliation`
on mount and after every action, never cached. The three checks are shown
separately because they fail for different reasons: trial balance per currency,
stored balances recomputed from their postings, and the hash chain re-derived
from genesis. Beside them, three controls corrupt the database on purpose — one
plain `UPDATE` against the balance cache, two that first disable the append-only
triggers. Each sits behind a dialog naming what it breaks and which check should
catch it, and the API's own note is echoed above the report so it is read
against a stated expectation. The FX position is shown but never flagged: the
two clearing legs are different units and are not supposed to cancel.

Reversals live on the statement rows. The original is struck through and stays
put with the compensating entry beneath it, because the journal only appends and
the UI would be lying if it edited a row. One caveat: a statement line carries no
`reversalOf`, and only the reversal's own response names the pair, so
`src/lib/reversal-index.ts` remembers what this tab watched happen. A reversal
posted before the page loaded reads as its own `REVERSAL` line.

## Rules the code holds to

- **Money is a decimal string end to end.** No `parseFloat`, no rounding, no
  float rendered. The one float is the transient tween inside `<Money>`, which
  always settles on the exact string the API returned.
- **Every write carries an `Idempotency-Key`.** One uuid per submit, stable
  across retries of that submit, reset on exactly two events: the payload
  changing and success. Mutations never auto-retry, which would defeat the
  header — it exists so the *client* decides.
- **`staleTime` is asymmetric on purpose.** Balances `0` (a stale balance is
  money the customer does not have), statements `30s` (append-only), the
  reconciliation report `0`, quotes never — a quote is single-use.
- **Invalidate exactly what moved.** Every write answers with the balance of
  every account it touched, and that map is the invalidation set.
- **No optimistic updates for money.** The server is the authority; a number
  that might be rolled back is the wrong trade in a ledger.
- **Errors are `application/problem+json`.** A 400 with `errors` lands on the
  offending fields, and `INSUFFICIENT_FUNDS` lands on the amount even though it
  names no field, because a toast would leave that field looking accepted. A
  refused read is explained by the screen showing it. Everything else toasts
  with the trace id.
- **Motion degrades.** `<MotionConfig reducedMotion="user">` at the root, and
  the two animations it cannot reach — the verdict flip and the spotlight
  scroll — check the preference themselves.

## Structure

```
src/lib/api/     fetch wrapper, ProblemError, endpoints, idempotency
src/lib/         query keys, invalidation, motion tokens, money formatting
src/features/    queries.ts and mutations.ts — the only fetchers
src/auth/        AuthContext, route guard
src/components/  atoms/ (incl. vendored shadcn ui/), molecules/, organisms/, templates/
src/pages/       screens
src/test/        Vitest setup and MSW handlers
```

No component calls `fetch`; pages compose and never fetch. Screens: `/accounts`,
`/accounts/:id`, `/cash-desk`, `/transfer`, `/exchange`, `/integrity`.

## Known limitation: the statement cursor

"Load older" pages on `before`, which the API filters as `occurred_at < before`
exclusively. The cursor is a timestamp alone, so two entries written in the same
millisecond at a page boundary are one indistinguishable instant and the second
is skipped with the first. Seeded movements are posted sequentially so the demo
never produces that tie, but concurrent writes to one account can, and the line
would go missing silently. The fix belongs on the API: a keyset cursor on
`(occurred_at, id)`, matching the ordering the query already uses.
