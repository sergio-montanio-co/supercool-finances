-- Re-runnable: applying this file to a database that already has these
-- objects is a no-op.
-- A quoted FX rate is a promise made at a point in time. Once an entry has been
-- posted against it the quote is spent: it cannot be re-used, and it cannot be
-- silently re-priced. Everything below exists so the database, not the caller,
-- is what enforces that.
CREATE TABLE IF NOT EXISTS fx_quotes (
    id                      UUID        PRIMARY KEY,
    from_currency           CHAR(3)     NOT NULL,
    to_currency             CHAR(3)     NOT NULL,
    scaled_rate             BIGINT      NOT NULL CHECK (scaled_rate > 0),
    quoted_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at              TIMESTAMPTZ NOT NULL,
    consumed_at             TIMESTAMPTZ,
    consumed_by_entry       UUID        REFERENCES journal_entries(id),

    -- A quote that expires at or before the instant it was quoted is unusable by
    -- construction; rejecting it here keeps an inverted clock or a bad TTL from
    -- reaching the pricing path as a silently dead quote.
    CONSTRAINT fx_quotes_validity_window CHECK (expires_at > quoted_at),

    -- Converting a currency into itself is not an FX operation. Allowing it would
    -- let a rate other than 1 be applied to a same-currency leg, which is a way to
    -- create or destroy money without any posting looking wrong.
    CONSTRAINT fx_quotes_distinct_currencies CHECK (from_currency <> to_currency)
);

-- One quote, one entry. Without this a single journal entry could claim two
-- quotes for the same conversion (or the same quote row could be re-pointed at
-- another entry), which would make the rate an entry was priced at ambiguous
-- after the fact. Partial so the many unconsumed quotes stay unconstrained.
CREATE UNIQUE INDEX IF NOT EXISTS fx_quotes_consumed_once
    ON fx_quotes (consumed_by_entry) WHERE consumed_by_entry IS NOT NULL;

-- Lookup path for pricing: the newest live quote for a currency pair.
CREATE INDEX IF NOT EXISTS fx_quotes_pair_idx
    ON fx_quotes (from_currency, to_currency, quoted_at DESC)
    WHERE consumed_at IS NULL;
