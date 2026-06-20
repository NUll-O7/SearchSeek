-- Durable store for query popularity counts.
-- Read path (suggestions) hits cache first; this table is the source of truth on miss.
CREATE TABLE IF NOT EXISTS queries (
    id SERIAL PRIMARY KEY,
    query TEXT NOT NULL UNIQUE,
    count BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for prefix scans used on cache miss (ILIKE 'prefix%').
CREATE INDEX IF NOT EXISTS idx_queries_query_prefix ON queries (query text_pattern_ops);

-- Recent activity for trending — batch writer appends rows; trending service aggregates.
CREATE TABLE IF NOT EXISTS search_events (
    id BIGSERIAL PRIMARY KEY,
    query TEXT NOT NULL,
    searched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_events_query_time ON search_events (query, searched_at DESC);
CREATE INDEX IF NOT EXISTS idx_search_events_searched_at ON search_events (searched_at DESC);
