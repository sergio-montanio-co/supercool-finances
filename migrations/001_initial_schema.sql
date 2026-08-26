-- Re-runnable: every object here is created only if it is not already there, so
-- applying this file to a database that already has the schema is a no-op and
-- `make migrate` can be run at any time. Note that IF NOT EXISTS only checks the
-- name: a table that exists with a different shape is left as it is rather than
-- reconciled. Functions and triggers use OR REPLACE instead, which does update
-- the definition in place -- and does so without a window in which a table sits
-- there unprotected, the way DROP followed by CREATE would.
CREATE TABLE IF NOT EXISTS accounts (
    id                      TEXT        PRIMARY KEY,
    owner_id                TEXT,
    type                    TEXT        NOT NULL
        CHECK (type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
    currency                CHAR(3)     NOT NULL,
    status                  TEXT        NOT NULL 
        CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
    allows_negative_balance BOOLEAN     NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS accounts_owner_idx
    ON accounts (owner_id) WHERE owner_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS journal_entries (
    id                      UUID        PRIMARY KEY,
    sequence                BIGSERIAL   NOT NULL UNIQUE,
    type                    TEXT        NOT NULL
        CHECK (type IN ('DEPOSIT','WITHDRAWAL','TRANSFER','FX_TRANSFER','REVERSAL','ADJUSTMENT')),
    occurred_at             TIMESTAMPTZ NOT NULL,
    recorded_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor_id                TEXT        NOT NULL,
    reference               TEXT,
    idempotency_key         TEXT,
    fx_rate_scaled          BIGINT,
    fx_from                 CHAR(3),
    fx_to                   CHAR(3),
    reversal_of             UUID        REFERENCES journal_entries(id),
    prev_hash               TEXT,
    hash                    TEXT,

    CONSTRAINT fx_fields_together CHECK (
        (fx_rate_scaled IS NULL     AND fx_from IS NULL     AND fx_to IS NULL) OR
        (fx_rate_scaled IS NOT NULL AND fx_from IS NOT NULL AND fx_to IS NOT NULL)
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_reversed_once
    ON journal_entries (reversal_of) WHERE reversal_of IS NOT NULL;

CREATE INDEX IF NOT EXISTS journal_entries_idempotency_idx
    ON journal_entries (idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS postings (
    id                      BIGSERIAL   PRIMARY KEY,
    entry_id                UUID        NOT NULL REFERENCES journal_entries(id),
    account_id              TEXT        NOT NULL REFERENCES accounts(id),
    direction               TEXT        NOT NULL CHECK (direction IN ('DEBIT','CREDIT')),
    amount_minor            BIGINT      NOT NULL CHECK (amount_minor > 0),
    currency                CHAR(3)     NOT NULL,
    position                SMALLINT    NOT NULL
);

CREATE INDEX IF NOT EXISTS postings_entry_idx
    ON postings (entry_id);

CREATE INDEX IF NOT EXISTS postings_account_idx
    ON postings (account_id, id DESC);

CREATE TABLE IF NOT EXISTS account_balances (
    account_id              TEXT        PRIMARY KEY REFERENCES accounts(id),
    currency                CHAR(3)     NOT NULL,
    balance_minor           BIGINT      NOT NULL DEFAULT 0,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idempotency_records (
    key                     TEXT        PRIMARY KEY,
    request_hash            TEXT        NOT NULL,
    status                  TEXT        NOT NULL CHECK (status IN ('IN_PROGRESS','COMPLETED')),
    response_body           JSONB,
    entry_id                UUID        REFERENCES journal_entries(id),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append only security layer direct in DB
CREATE OR REPLACE FUNCTION reject_mutation() RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION
        'Table % is append-only; corrections must be recorded as reversal entries',
        TG_TABLE_NAME
        USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER journal_entries_append_only
    BEFORE UPDATE OR DELETE ON journal_entries
    FOR EACH ROW EXECUTE FUNCTION reject_mutation();

CREATE OR REPLACE TRIGGER postings_append_only
    BEFORE UPDATE OR DELETE ON postings
    FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Invariant layer direct in DB
CREATE OR REPLACE FUNCTION assert_entry_balanced() RETURNS TRIGGER AS $$
DECLARE
    posting_count INT;
    imbalance     RECORD;
BEGIN
    SELECT count(*) INTO posting_count FROM postings WHERE entry_id = NEW.entry_id;

    IF posting_count < 2 THEN
        RAISE EXCEPTION
        'Journal entry % has % posting(s); every movement needs an origin and a destination',
        NEW.entry_id, posting_count
        USING ERRCODE = '23514';
    END IF;

    FOR imbalance IN
        SELECT
            currency,
            SUM(CASE WHEN direction = 'DEBIT'  THEN amount_minor ELSE 0 END) AS debits,
            SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END) AS credits
        FROM postings
        WHERE entry_id = NEW.entry_id
            GROUP BY currency
            HAVING SUM(CASE WHEN direction = 'DEBIT' THEN amount_minor ELSE -amount_minor END) <> 0
        LOOP
            RAISE EXCEPTION
            'Journal entry % does not balance in %: debits % vs credits %',
            NEW.entry_id, imbalance.currency, imbalance.debits, imbalance.credits
            USING ERRCODE = '23514';
        END LOOP;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Postgres rejects OR REPLACE for constraint triggers, so this one is created
-- only when it is absent. Nothing is lost by that: what the trigger *does* lives
-- in assert_entry_balanced() above, which is replaced on every run.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'postings'::regclass
          AND tgname = 'postings_entry_must_balance'
          AND NOT tgisinternal
    ) THEN
        CREATE CONSTRAINT TRIGGER postings_entry_must_balance
            AFTER INSERT ON postings
            DEFERRABLE INITIALLY DEFERRED
            -- Runs on commit not on insert, so that all postings are present before the check is made
            FOR EACH ROW EXECUTE FUNCTION assert_entry_balanced();
    END IF;
END;
$$;
