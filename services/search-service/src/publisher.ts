import { getStreamRedis, config } from "@typeahead/shared";
import type { SearchEvent } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";

/**
 * Write path event publisher.
 *
 * WHY return before DB write?
 * - User-facing latency must not include durable persistence + cache invalidation.
 * - Search submission is fire-and-forget from the user's perspective.
 * - Batch writer aggregates events → fewer DB writes under burst traffic.
 *
 * Redis Streams chosen over direct DB UPDATE:
 * - Buffers spikes; batch-writer can coalesce duplicate queries.
 * - Decouples search-service deploy from writer scaling.
 */

export async function publishSearchEvent(query: string): Promise<void> {
  const redis = getStreamRedis();
  const event: SearchEvent = {
    query: query.trim().toLowerCase(),
    timestamp: Date.now(),
  };

  await redis.xadd(
    config.batchStreamKey,
    "*",
    "query",
    event.query,
    "timestamp",
    String(event.timestamp)
  );

  metrics.increment("search_events_published_total");
}
