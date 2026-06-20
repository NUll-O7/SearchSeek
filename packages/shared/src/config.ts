/**
 * Centralized environment configuration.
 * Each service reads the same variable names — keeps Docker/local parity.
 */

function env(key: string, fallback?: string): string {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

function envInt(key: string, fallback: number): number {
  const raw = process.env[key];
  return raw ? parseInt(raw, 10) : fallback;
}

function envFloat(key: string, fallback: number): number {
  const raw = process.env[key];
  return raw ? parseFloat(raw) : fallback;
}

export const config = {
  databaseUrl: env("DATABASE_URL", "postgresql://typeahead:typeahead@localhost:5432/typeahead"),

  redisCacheNodeUrls: env(
    "REDIS_CACHE_NODES",
    "redis://localhost:6380,redis://localhost:6381,redis://localhost:6382"
  ).split(","),

  redisStreamUrl: env("REDIS_STREAM_URL", "redis://localhost:6379"),

  hashRingVirtualNodes: envInt("HASH_RING_VIRTUAL_NODES", 128),

  batchFlushIntervalMs: envInt("BATCH_FLUSH_INTERVAL_MS", 5000),
  batchFlushThreshold: envInt("BATCH_FLUSH_THRESHOLD", 50),
  batchStreamKey: env("BATCH_STREAM_KEY", "search:events"),
  batchConsumerGroup: env("BATCH_CONSUMER_GROUP", "batch-writer"),

  trendingWindowSeconds: envInt("TRENDING_WINDOW_SECONDS", 3600),
  trendingRecencyWeight: envFloat("TRENDING_RECENCY_WEIGHT", 0.6),
  trendingHistoryWeight: envFloat("TRENDING_HISTORY_WEIGHT", 0.4),

  suggestCacheTtlSeconds: envInt("SUGGEST_CACHE_TTL_SECONDS", 300),

  suggestionServiceUrl: env("SUGGESTION_SERVICE_URL", "http://localhost:3001"),
  searchServiceUrl: env("SEARCH_SERVICE_URL", "http://localhost:3002"),
  trendingServiceUrl: env("TRENDING_SERVICE_URL", "http://localhost:3003"),
  gatewayPort: envInt("GATEWAY_PORT", 3000),
};
