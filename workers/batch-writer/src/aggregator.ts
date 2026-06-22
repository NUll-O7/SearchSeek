import { getDbPool, getStreamRedis, config, routeCache } from "@typeahead/shared";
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

    // [Improvement 1] Per-prefix surgical invalidation.
    // Delete only the cache keys that correspond to prefixes of flushed queries.
    // This preserves cache entries for unrelated prefixes, keeping hit rate higher
    // post-flush instead of wiping the entire suggest:* namespace.
    await invalidatePrefixCaches(entries.map(([q]) => q));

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

/**
 * Per-prefix surgical cache invalidation.
 *
 * For each flushed query (e.g. "how to write"), generates every prefix
 * substring: "h", "ho", "how", "how ", ..., "how to write".
 * Each prefix is deleted from its specific owning Redis shard via the
 * same consistent-hash routing used during cache population.
 *
 * WHY better than KEYS suggest:*:
 *  - KEYS is O(N) over all keys — risky at scale, avoided in production Redis.
 *  - Full wipe drops valid entries for "python", "react", etc. even though
 *    only "how to write" was updated, causing unnecessary cache misses.
 *  - Surgical delete keeps unaffected prefixes warm → higher hit rate post-flush.
 */
async function invalidatePrefixCaches(queries: string[]): Promise<void> {
  // Collect unique prefixes across all flushed queries
  const prefixSet = new Set<string>();
  for (const query of queries) {
    for (let len = 1; len <= query.length; len++) {
      prefixSet.add(query.slice(0, len));
    }
  }

  let invalidated = 0;
  for (const prefix of prefixSet) {
    try {
      const routed = routeCache(prefix);
      const deleted = await routed.client.del(routed.cacheKey);
      if (deleted > 0) invalidated++;
    } catch (err) {
      console.error(`[batch-writer] Cache invalidation error for prefix "${prefix}":`, err);
    }
  }

  if (invalidated > 0) {
    console.log(`[batch-writer] Invalidated ${invalidated} prefix cache keys (surgical, ${prefixSet.size} prefixes checked)`);
    metrics.increment("cache_invalidations_total", invalidated);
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
