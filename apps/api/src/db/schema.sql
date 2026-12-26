CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS kyc_sessions (
    session_id      UUID PRIMARY KEY,
    nonce           TEXT NOT NULL,
    challenges_json JSONB NOT NULL,
    status          TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | COMPLETED | EXPIRED
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS face_embeddings (
    embedding_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_ref        TEXT NOT NULL,
    embedding       vector(512) NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_face_embeddings_cosine
    ON face_embeddings USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 100);

CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id      UUID NOT NULL REFERENCES kyc_sessions(session_id) ON DELETE CASCADE,
    verdict         TEXT NOT NULL, -- PASS | REVIEW | REJECT
    risk_score      DOUBLE PRECISION NOT NULL,
    confidence      DOUBLE PRECISION NOT NULL,
    reason_codes    JSONB NOT NULL,
    signals_json    JSONB NOT NULL,
    metadata_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    evaluated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_evaluated_at
    ON audit_logs (evaluated_at DESC);
