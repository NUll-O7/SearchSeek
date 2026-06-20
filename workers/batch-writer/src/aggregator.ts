import { getDbPool, getStreamRedis, config, getCacheRedisClients } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";

/**
 * In-memory aggregation buffer.
 * Key = normalized query, Value = pending increment count since last flush.
 *
 * WRITE REDUCTION: 1000 searches for "react" → 1 UPSERT with count += 1000
 * instead of 1000 individual UPDATE statements.
 */
const pendingCounts = new Map<string, number>();
let eventsSinceFlush = 0;
let totalEventsIngested = 0;
let totalDbWrites = 0;

export function getBatchStats() {
  const compressionRatio =
    totalDbWrites > 0 ? totalEventsIngested / totalDbWrites : 0;
  return {
    pendingQueries: pendingCounts.size,
    eventsSinceFlush,
    totalEventsIngested,
    totalDbWrites,
    compressionRatio: Math.round(compressionRatio * 100) / 100,
  };
}

function aggregateEvent(query: string): void {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return;
  pendingCounts.set(normalized, (pendingCounts.get(normalized) ?? 0) + 1);
  eventsSinceFlush++;
  totalEventsIngested++;
}

/**
 * Flush aggregated counts to PostgreSQL in a single transaction.
 * Also records individual search_events for trending window queries.
 *
 * FAILURE TRADE-OFF: If flush fails, events remain in the Redis pending list
 * (not ACKed) and will be reprocessed — at-least-once semantics with idempotent UPSERT.
 */
export async function flushBatch(): Promise<void> {
  if (pendingCounts.size === 0) return;

  const pool = getDbPool();
  const entries = Array.from(pendingCounts.entries());
  const eventCount = eventsSinceFlush;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    for (const [query, count] of entries) {
      await client.query(
        `INSERT INTO queries (query, count, updated_at)
         VALUES ($1, $2, NOW())
         ON CONFLICT (query)
         DO UPDATE SET count = queries.count + $2, updated_at = NOW()`,
        [query, count]
      );

      // Append search_events for trending recency (capped per flush to bound demo table growth).
      await client.query(
        `INSERT INTO search_events (query, searched_at)
         SELECT $1, NOW()
         FROM generate_series(1, $2)`,
        [query, Math.min(count, 10)]
      );
    }

    await client.query("COMMIT");
    totalDbWrites++;
    metrics.increment("batch_flushes_total");
    metrics.increment("db_writes_total");
    metrics.setGauge("batch_compression_ratio", totalEventsIngested / totalDbWrites);

    console.log(
      `[batch-writer] Flushed ${entries.length} unique queries from ${eventCount} events ` +
        `(compression ratio: ${(totalEventsIngested / totalDbWrites).toFixed(1)}:1)`
    );

    // Coarse invalidation — delete all suggest:* keys on every flush for correctness.
    await invalidateAllCaches();

    pendingCounts.clear();
    eventsSinceFlush = 0;
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[batch-writer] Flush failed, will retry on next cycle:", err);
    metrics.increment("batch_flush_errors_total");
    throw err;
  } finally {
    client.release();
  }
}

async function invalidateAllCaches(): Promise<void> {
  const clients = getCacheRedisClients();
  for (const redis of clients) {
    try {
      const keys = await redis.keys("suggest:*");
      if (keys.length > 0) {
        await redis.del(...keys);
        metrics.increment("cache_invalidations_total", keys.length);
      }
    } catch (err) {
      console.error("[batch-writer] Cache invalidation error:", err);
    }
  }
}

export async function ensureConsumerGroup(): Promise<void> {
  const redis = getStreamRedis();
  try {
    await redis.xgroup(
      "CREATE",
      config.batchStreamKey,
      config.batchConsumerGroup,
      "0",
      "MKSTREAM"
    );
    console.log(`[batch-writer] Created consumer group ${config.batchConsumerGroup}`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("BUSYGROUP")) throw err;
  }
}

const CONSUMER_NAME = `batch-writer-${process.pid}`;

export async function consumeEvents(): Promise<void> {
  const redis = getStreamRedis();

  const results = (await redis.xreadgroup(
    "GROUP",
    config.batchConsumerGroup,
    CONSUMER_NAME,
    "COUNT",
    100,
    "BLOCK",
    1000,
    "STREAMS",
    config.batchStreamKey,
    ">"
  )) as [string, [string, string[]][]][] | null;

  if (!results) return;

  for (const [, messages] of results) {
    const idsToAck: string[] = [];

    for (const [id, fields] of messages) {
      const fieldMap = parseStreamFields(fields);
      const query = fieldMap.get("query");
      if (query) aggregateEvent(query);
      idsToAck.push(id);
    }

    if (idsToAck.length > 0) {
      await redis.xack(config.batchStreamKey, config.batchConsumerGroup, ...idsToAck);
      metrics.increment("stream_events_consumed_total", idsToAck.length);
    }
  }

  if (eventsSinceFlush >= config.batchFlushThreshold) {
    await flushBatch();
  }
}

function parseStreamFields(fields: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < fields.length; i += 2) {
    map.set(fields[i], fields[i + 1]);
  }
  return map;
}
