
CREATE TABLE urls (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    short_code VARCHAR(16) NOT NULL UNIQUE,

    original_url TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expires_at TIMESTAMPTZ,

    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX idx_urls_created_at
ON urls(created_at DESC);
