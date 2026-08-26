# Supercool Finances — web

React demo frontend for the NestJS double-entry ledger in this repo. Standalone
package: its own `package.json` and `yarn.lock`, no workspace, and it never
modifies the backend.

## Running it

The API must be up first, in demo mode — token issuance and the tamper route
exist nowhere else:

```bash
# from the repo root
DEMO_MODE=true make up && make migrate && make seed
yarn start:dev            # API on :3000
```

Then:

```bash
cd web
yarn install
yarn dev                  # http://localhost:5173
```

`vite.config.ts` proxies `/v1` to `http://localhost:3000`. The API sends no CORS
headers, so the proxy is the only way the browser reaches it — nothing under
`src/` may use an absolute API URL.

`make reset && make migrate && make seed` puts the book back after the chaos
controls on `/integrity` have been used. Nothing in the UI repairs a ledger,
because nothing in a UI can.

### Pointing it at an API without demo mode

Two routes are demo-only: `POST /v1/auth/tokens`, which answers 403 when demo
mode is off, and `POST /v1/demo/tamper`, whose controller is not registered at
all so the route is genuinely absent. Everything else — including
`GET /v1/reconciliation`, an audit endpoint gated on the `ledger:audit` scope —
works either way, which is why `/integrity` keeps its report and drops only the
chaos controls.

Set `VITE_DEMO_MODE=false` in `web/.env.local` to hide those controls from the
start. The app also corrects a drifted flag on its own: a 403 from token
issuance is unambiguous, so the first sign-in or silent re-mint against a
non-demo API settles it. Without a token there is no app at all, so in practice
you need demo mode on to see any of this.

| script           | what it does                          |
| ---------------- | ------------------------------------- |
| `yarn dev`       | Vite dev server with the `/v1` proxy  |
| `yarn build`     | typecheck, then production bundle     |
| `yarn test`      | Vitest + Testing Library + MSW        |
| `yarn lint`      | ESLint                                |
| `yarn typecheck` | `tsc -b --noEmit`                     |

## The three identities

No passwords: a real deployment delegates that to an identity provider, and
`POST /v1/auth/tokens` stands in for one. The ownership guard compares the
token's subject to the account's owner, so the identity you pick *is* the money
you can move.

| sign in as      | holds                                          | good for                                             |
| --------------- | ---------------------------------------------- | ---------------------------------------------------- |
| `user-sergio`   | `customer:sergio:USD`, `customer:sergio:MXN`   | everything — the only identity that can exchange, since both legs of an FX transfer must be the caller's |
| `user-maria`    | `customer:maria:USD`                           | the counterparty on a transfer                       |
| `user-merchant` | `customer:merchant:USD`                        | receiving a payment                                  |

The bank's own accounts (`system:settlement:*`, `system:fx_clearing:*`) have no
owner and cannot be signed in as. The API has no route that lists accounts — on
purpose — so the seeded directory is hardcoded in `src/lib/directory.ts`,
mirroring `src/modules/ledger/infrastructure/seed/seed.ts`. That is the only
file in the app containing an account id.

## What this UI is built to show

**A retry is not a second payment.** A client that times out does not know
whether the money moved, so the only safe thing it can do is send the request
again. `/transfer` sends the identical request twice under one
`Idempotency-Key` and puts both responses side by side: same entry id, same
balances, and the second one stamped REPLAYED. Then it re-sends that spent key
with the amount changed by one minor unit, and the ledger refuses with a 409
rather than replaying — because the stored response answers a question this
request is not asking. Both outcomes are rendered as answers from the ledger,
not as errors: `src/lib/api/attempt.ts` carries an expected refusal as a value
so it lands beside the response it contradicts instead of in a toast.

The destination card on that screen carries no balance until the transfer lands.
`GET /v1/accounts/:id/balance` is behind the ownership guard and a destination is
by definition somebody else's account — being allowed to send money to an account
is not being allowed to read it — so the screen does not ask, and does not
explain itself either. The figure arrives with the transfer's own response, which
names the balance of every account the entry touched.

**A price is honoured once.** `/exchange` asks for a quote, then counts its life
down from the `expiresAt` the API returned rather than from a local tick, so a
tab that was asleep for ninety seconds comes back reading thirty and not a
hundred and twenty. While the quote is alive the screen previews the converted
figure in minor units with BigInt, and when the transfer settles it shows the
authoritative figure the ledger returned and says so if the two ever differ.
Posting the same quote again is refused with `QUOTE_ALREADY_USED`, under a fresh
idempotency key so the refusal cannot hide behind a replay.

**A book that can be proved sound on demand.** `/integrity` runs
`GET /v1/reconciliation` on mount and after every action, never cached — a proof
that might be a minute old proves nothing. Three independent checks are shown
separately because they fail for different reasons: the trial balance per
currency, every stored balance recomputed from the postings behind it, and the
hash chain re-derived from the genesis hash forward. Beside them are three
controls that corrupt the database on purpose — one plain `UPDATE` against the
balance cache, and two that first have to disable the append-only triggers. Each
is behind a confirm dialog that states what it will break and which check should
catch it, and the API's own note is echoed above the report, so the report is
read against a stated expectation rather than a guess. The FX position is
reported alongside but never flagged: the two clearing legs are different units
of account and are not supposed to cancel.

Reversals live on the statement rows. The original entry is struck through and
stays exactly where it was, with the compensating entry hanging beneath it — the
journal only appends, and the UI would be lying if it edited or removed a row.
A second reversal of the same entry renders the 409 `ENTRY_ALREADY_REVERSED`
under the row it is about. One caveat worth knowing: a statement line carries no
`reversalOf`, and the only response that names the pair is the reversal's own,
so `src/lib/reversal-index.ts` remembers what this tab watched happen. A
reversal posted before the page loaded reads as its own `REVERSAL` line, because
that is genuinely all the API said about it.

## Rules the code holds to

- **Money is a decimal string end to end.** Never `parseFloat` for arithmetic,
  never round, never render a float. `src/lib/money-format.ts` groups and splits
  amounts as text; the only float is the transient tween inside `<Money>`, which
  always settles on the exact string the API returned. Every figure wears
  `font-variant-numeric: tabular-nums` — this is a ledger, misaligned digits
  look wrong.
- **Every write carries an `Idempotency-Key`.** `useIdempotencyKey(payload)`
  mints one uuid per submit and keeps it stable across retries of that same
  submit. It resets on exactly two events: the payload changing, and a
  successful submit. Mutations never auto-retry — retrying a write in the
  library defeats the header, which exists so the *client* decides.
- **`staleTime` is asymmetric on purpose.** Balances `0` (a stale balance is
  money the customer does not have), statements `30s` (append-only), the
  reconciliation report `0`, quotes never cached because a quote is single-use.
- **Invalidate exactly what moved.** Every write answers with the balance of
  every account it touched, and that map *is* the invalidation set.
- **No optimistic updates for money.** The server is the authority on a balance;
  a number that might be rolled back is the wrong trade in a ledger.
- **Errors are `application/problem+json`.** They become a `ProblemError`
  carrying `status`, `type`, `title`, `detail`, `traceId` and `errors`. A 400
  with `errors` lands on the offending form fields; `INSUFFICIENT_FUNDS` lands
  on the amount even though it names no field, because a toast would leave that
  field looking accepted. Everything else toasts with the trace id, click to
  copy.
- **Motion degrades.** `<MotionConfig reducedMotion="user">` at the root, shared
  timings in `src/lib/motion.ts`, CSS animations clamped by a
  `prefers-reduced-motion` block, and the two animations the root cannot reach —
  the verdict card's flip and the spotlight scroll — check the preference
  themselves.

## Structure

```
src/
  lib/api/        typed fetch wrapper, ProblemError, endpoints, idempotency
  lib/            query keys, invalidation, motion tokens, money formatting
  features/*/     queries.ts (reads) and mutations.ts (writes) — the only fetchers
  auth/           AuthContext, route guard
  components/     atoms/ (incl. shadcn ui/), molecules/, organisms/, templates/
  pages/          screens
  test/           Vitest setup and MSW handlers
```

No component calls `fetch`; pages compose and never fetch. Screens: `/accounts`,
`/accounts/:id`, `/cash-desk`, `/transfer`, `/exchange`, `/integrity`.

## Known limitation: the statement cursor

"Load older" pages on `before`, which the API filters as `occurred_at < before`,
exclusively. The cursor is a timestamp alone, so two entries written in the same
millisecond sit on a page boundary as one indistinguishable instant: asking for
everything before it skips the second one as well as the first.

Nothing in the demo produces that tie — movements are posted sequentially — but
concurrent writes to one account can, and the line would be dropped silently.
The fix belongs on the API rather than here: a keyset cursor on
`(occurred_at, id)`, matching the `ORDER BY je.occurred_at DESC, je.id DESC`
the query already uses. Left as it is deliberately, and written down rather than
discovered.
