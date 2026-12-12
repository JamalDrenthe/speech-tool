CREATE TABLE IF NOT EXISTS speechos_usage_jobs (
    uid TEXT NOT NULL,
    request_id TEXT NOT NULL,
    month TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('generation', 'transcription')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    state TEXT NOT NULL CHECK (state IN ('reserved', 'used', 'released')),
    started_at INTEGER NOT NULL,
    settled_at INTEGER,
    PRIMARY KEY (uid, request_id)
) STRICT;

CREATE INDEX IF NOT EXISTS speechos_usage_balance
ON speechos_usage_jobs (uid, month, kind) WHERE state IN ('reserved', 'used');
