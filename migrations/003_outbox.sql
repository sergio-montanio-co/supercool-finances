-- Re-runnable: applying this file to a database that already has these
-- objects is a no-op.
CREATE TABLE IF NOT EXISTS outbox_events (
    id               UUID        PRIMARY KEY,
    entry_id         UUID        NOT NULL REFERENCES journal_entries(id),
    type             TEXT        NOT NULL,
    payload          JSONB       NOT NULL,
    status           TEXT        NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','PUBLISHED','PARKED')),
    attempts         INT         NOT NULL DEFAULT 0,
    next_attempt_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at     TIMESTAMPTZ,
    last_error       TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT published_has_timestamp CHECK (
        (status = 'PUBLISHED') = (published_at IS NOT NULL)
    )
);

-- The worker only ever asks for due pending work, so that is what the index
-- covers.
CREATE INDEX IF NOT EXISTS outbox_due_idx
    ON outbox_events (next_attempt_at)
    WHERE status = 'PENDING';
