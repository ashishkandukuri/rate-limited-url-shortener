
-- 1. Create users table.
CREATE TABLE IF NOT EXISTS users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Add ownership to the existing urls table.
ALTER TABLE urls
ADD COLUMN IF NOT EXISTS user_id BIGINT
REFERENCES users(id)
ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_urls_user_id
ON urls(user_id);

-- 3. Create click analytics table.
CREATE TABLE IF NOT EXISTS url_clicks (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    url_id BIGINT NOT NULL
        REFERENCES urls(id)
        ON DELETE CASCADE,

    clicked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    referrer TEXT,

    user_agent TEXT
);

-- 4. Indexes for analytics queries.
CREATE INDEX IF NOT EXISTS idx_url_clicks_url_id
ON url_clicks(url_id);

CREATE INDEX IF NOT EXISTS idx_url_clicks_clicked_at
ON url_clicks(clicked_at DESC);

CREATE INDEX IF NOT EXISTS idx_url_clicks_url_date
ON url_clicks(url_id, clicked_at DESC);
