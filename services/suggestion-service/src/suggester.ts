import type { Suggestion } from "@typeahead/shared";
import {
  MAX_SUGGESTIONS,
  getDbPool,
  routeCache,
  config,
} from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";

/**
 * Read path: cache-first prefix lookup.
 *
 * On HIT: return cached JSON list (already ranked).
 * On MISS: query PostgreSQL with ILIKE prefix%, rank by count DESC, populate cache with TTL.
 *
 * Trending mode delegates scoring to trending-service HTTP call — keeps ranking logic isolated.
 */

export async function getSuggestionsFromCache(
  prefix: string
): Promise<{ suggestions: Suggestion[]; hit: boolean }> {
  const routed = routeCache(prefix);

  try {
    const cached = await routed.client.get(routed.cacheKey);
    if (cached) {
      metrics.increment("cache_hits_total");
      return { suggestions: JSON.parse(cached) as Suggestion[], hit: true };
    }
    metrics.increment("cache_misses_total");
    return { suggestions: [], hit: false };
  } catch (err) {
    // Cache node unreachable — degrade to DB without failing the request.
    console.error(`[suggestion] Cache node ${routed.nodeId} error:`, err);
    metrics.increment("cache_errors_total");
    metrics.increment("cache_misses_total");
    return { suggestions: [], hit: false };
  }
}

export async function getSuggestionsFromDb(prefix: string): Promise<Suggestion[]> {
  const pool = getDbPool();
  const normalized = prefix.toLowerCase().trim();

  const result = await pool.query<{ query: string; count: string }>(
    `SELECT query, count
     FROM queries
     WHERE LOWER(query) LIKE $1
     ORDER BY count DESC
     LIMIT $2`,
    [`${normalized}%`, MAX_SUGGESTIONS]
  );

  metrics.increment("db_reads_total");

  return result.rows.map((row: { query: string; count: string }) => ({
    query: row.query,
    count: parseInt(row.count, 10),
  }));
}

export async function populateCache(prefix: string, suggestions: Suggestion[]): Promise<void> {
  const routed = routeCache(prefix);
  try {
    await routed.client.setex(
      routed.cacheKey,
      config.suggestCacheTtlSeconds,
      JSON.stringify(suggestions)
    );
    metrics.increment("cache_writes_total");
  } catch (err) {
    console.error(`[suggestion] Failed to populate cache on ${routed.nodeId}:`, err);
  }
}

export async function fetchTrendingScores(
  prefix: string
): Promise<Map<string, number>> {
  const url = new URL("/internal/scores", process.env.TRENDING_SERVICE_URL ?? "http://localhost:3003");
  url.searchParams.set("prefix", prefix);

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return new Map();
    const data = (await res.json()) as { scores: Array<{ query: string; score: number }> };
    return new Map(data.scores.map((s) => [s.query.toLowerCase(), s.score]));
  } catch {
    // Trending service down — fall back to base count ranking only.
    return new Map();
  }
}
