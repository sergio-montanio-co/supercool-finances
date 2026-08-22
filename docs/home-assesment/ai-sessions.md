
## Session Entry

PROMPT:
Explain the standard accounting model for a multi-currency double-entry ledger: the five account types and their normal balance sides, why a customer deposit is a liability for the bank, and how a currency exchange between two customer accounts is represented as journal entries. Include the balancing invariant for multi-currency entries.

OUTPUT:
## The five account types

| Type | Normal balance | Increases with | Decreases with |
|---|---|---|---|
| Asset | Debit | Debit | Credit |
| Liability | Credit | Credit | Debit |
| Equity | Credit | Credit | Debit |
| Revenue / Income | Credit | Credit | Debit |
| Expense | Debit | Debit | Credit |

These fall out of the accounting equation:

```
Assets = Liabilities + Equity
Assets + Expenses = Liabilities + Equity + Revenue    (expanded, period form)
```

Everything on the left of the expanded equation has a debit normal balance; everything on the right has a credit normal balance. Revenue and expense are really temporary sub-accounts of equity that get closed into retained earnings at period end.

In implementation terms it's usually cleaner to store a **signed** amount per line (debit positive, credit negative) and give each account a `normalBalance` direction. Then "balance in natural terms" = `sign * signedSum`, and you never have to store two nullable `debit`/`credit` columns.

## Why a customer deposit is a liability

From the *bank's* books, the customer's money is not the bank's money — it's an obligation to return funds on demand. A deposit is an unsecured, on-demand loan from the customer to the bank.

Customer deposits $100 cash:

```
Dr  Asset:      Cash / Reserves at central bank      100.00 USD
Cr  Liability:  Deposits – Customer A – USD          100.00 USD
```

The bank's assets rise by 100 and its obligations rise by 100; equity is unchanged. The bank profits by deploying that asset (lending, investing) at a higher yield than it pays on the liability — not by owning the deposit.

The direction confuses people because it's inverted relative to the customer's own books, where the same balance is an asset (`Dr Cash at Bank`). Both are correct; they are mirror-image ledgers.

Practical consequence for a ledger system: a customer "balance" is the credit balance of their liability account. A negative liability balance (debit balance) means the customer owes the bank — an overdraft — and most systems either forbid it with a balance check inside the posting transaction or route it to a distinct receivable account.

## Currency exchange between two accounts

The key insight: **you cannot balance a debit in USD against a credit in MXN.** They are different units of measure; a journal entry that "balances" only after applying an exchange rate is not balanced at all — it's two entries pretending to be one.

An FX conversion is therefore represented as **two independent balanced legs — one per currency — joined by a bridge account**, usually called an *FX position*, *currency exchange*, or *conversion clearing* account (one per currency). The bank sits in the middle as principal.

Customer A sells 1,000 USD; customer B receives MXN. Bank mid-rate 18.0000 MXN/USD, bank keeps a 100 MXN spread:

```
-- USD leg --
Dr  Liability: Deposits – Customer A – USD          1,000.00 USD
Cr  Asset:     FX Position – USD                    1,000.00 USD

-- MXN leg --
Dr  Asset:     FX Position – MXN                   18,000.00 MXN
Cr  Liability: Deposits – Customer B – MXN         17,900.00 MXN
Cr  Revenue:   FX Spread Income – MXN                 100.00 MXN
```

Read the four movements:

- Customer A's claim on the bank shrinks by 1,000 USD (debit to a liability = decrease).
- The bank is now long 1,000 USD in its own trading position.
- The bank is short 18,000 MXN, which it pays out.
- Customer B's claim grows by 17,900 MXN, and 100 MXN falls to income.

The FX position accounts are where the bank's actual currency risk lives. They are *not* expected to net to zero across currencies — after this trade the bank is long USD and short MXN. Periodic **revaluation** marks them to the current rate and books the difference:

```
Dr/Cr  Asset: FX Position – <ccy>              Δ  <ccy>
Cr/Dr  Revenue/Expense: FX Revaluation Gain/Loss   <reporting ccy>
```

If the exchange is between two accounts *of the same customer*, nothing structural changes — only the two deposit accounts differ, and the same four lines apply.

Note the shape difference from a same-currency transfer, which needs no bridge:

```
Dr  Liability: Deposits – Customer A – USD            250.00 USD
Cr  Liability: Deposits – Customer B – USD            250.00 USD
```

## The balancing invariant

Two invariants, at two levels. Both must hold for an entry to post.

**1. Per-currency balance (hard invariant).** For every journal entry *E* and every currency *c* appearing in it:

```
Σ debits(line) = Σ credits(line)   for all lines where line.currency = c
```

Equivalently, with signed amounts: `Σ signedAmount = 0, grouped by currency`. An entry touching *n* currencies must satisfy *n* independent sums. Verifying the entry above:

```
USD:  +1,000.00  −1,000.00                = 0   ✓
MXN:  +18,000.00 −17,900.00 −100.00       = 0   ✓
```

An entry that balances in aggregate but not per currency is invalid, no matter what rate you apply.

**2. Reporting-currency balance (soft, rate-dependent).** If each line also carries a converted amount in the entity's base/reporting currency — needed for consolidated financial statements — then across *all* lines regardless of currency:

```
Σ baseAmount(line) = 0
```

This does **not** balance automatically, because the two legs are converted at rates that need not be exactly reciprocal (bid/ask spread, different rate sources, rounding to minor units). Any residual is not an error to reject — it is the economic result of the trade, and it is closed out by an explicit balancing line to **FX Gain/Loss** (or, when the difference is the dealt spread rather than a rate move, to FX spread income as above). The rule is: *rate residual never silently disappears; it always lands in a P&L account.*

Two supporting constraints that make invariant 1 enforceable in practice:

- **Every account is denominated in exactly one currency.** A "USD/MXN account" makes the invariant unstateable. Multi-currency customers get one account per currency under a shared parent.
- **Amounts are integers in minor units** (cents, centavos), with the currency's exponent stored alongside. Floating-point sums will violate `Σ = 0` on entries that are economically correct. Rounding happens only at conversion, and the rounding remainder goes to FX Gain/Loss like any other residual.

And the usual posting rules: entries are immutable once posted (corrections are reversing entries, not edits), all lines of an entry commit atomically in one database transaction, and the entry stores the rate and rate source used so the conversion is auditable and reproducible.

---
