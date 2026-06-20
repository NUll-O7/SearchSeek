import { getDbPool, config } from "@typeahead/shared";
import type { TrendingItem } from "@typeahead/shared";

/**
 * Trending score = historyWeight * log1p(historicalCount) + recencyWeight * recentCount
 *
 * WHY separate from base count ranking?
 * - All-time counts permanently favor stale popular queries ("facebook", "google").
 * - Recent activity window surfaces emerging queries without erasing history.
 * - log1p dampens mega-popular queries so short spikes can compete fairly.
 *
 * TRADE-OFF: log1p means a query with 1M historical searches still ranks high,
 * but a 50-search spike in the last hour can overtake a 500-search stale query.
 */

export async function computeTrendingScores(limit = 20): Promise<TrendingItem[]> {
  const pool = getDbPool();
  const windowSeconds = config.trendingWindowSeconds;
  const historyW = config.trendingHistoryWeight;
  const recencyW = config.trendingRecencyWeight;

  const result = await pool.query<{
    query: string;
    historical_count: string;
    recent_count: string;
  }>(
    `SELECT
       q.query,
       q.count AS historical_count,
       COALESCE(recent.cnt, 0) AS recent_count
     FROM queries q
     LEFT JOIN (
       SELECT query, COUNT(*) AS cnt
       FROM search_events
       WHERE searched_at >= NOW() - INTERVAL '1 second' * $1
       GROUP BY query
     ) recent ON recent.query = q.query
     WHERE q.count > 0 OR COALESCE(recent.cnt, 0) > 0
     ORDER BY (
       $2::float * LN(1 + q.count) + $3::float * COALESCE(recent.cnt, 0)
     ) DESC
     LIMIT $4`,
    [windowSeconds, historyW, recencyW, limit]
  );

  // Fallback: if no trending data (e.g., empty search_events table), return popular queries by historical count.
  if (result.rows.length === 0) {
    const fallback = await pool.query<{ query: string; historical_count: string }>(
      `SELECT query, count AS historical_count
       FROM queries
       WHERE count > 0
       ORDER BY count DESC
       LIMIT $1`,
      [limit]
    );

    return fallback.rows.map((row) => {
      const historicalCount = parseInt(row.historical_count, 10);
      return {
        query: row.query,
        score: Math.round(historyW * Math.log1p(historicalCount) * 1000) / 1000,
        historicalCount,
        recentCount: 0,
      };
    });
  }

  return result.rows.map((row: { query: string; historical_count: string; recent_count: string }) => {
    const historicalCount = parseInt(row.historical_count, 10);
    const recentCount = parseInt(row.recent_count, 10);
    const score =
      historyW * Math.log1p(historicalCount) + recencyW * recentCount;

    return {
      query: row.query,
      score: Math.round(score * 1000) / 1000,
      historicalCount,
      recentCount,
    };
  });
}

/** Prefix-filtered scores for suggestion-service trending re-rank. */
export async function computePrefixScores(prefix: string): Promise<Array<{ query: string; score: number }>> {
  const pool = getDbPool();
  const normalized = prefix.toLowerCase().trim();
  const windowSeconds = config.trendingWindowSeconds;
  const historyW = config.trendingHistoryWeight;
  const recencyW = config.trendingRecencyWeight;

  const result = await pool.query<{
    query: string;
    historical_count: string;
    recent_count: string;
  }>(
    `SELECT
       q.query,
       q.count AS historical_count,
       COALESCE(recent.cnt, 0) AS recent_count
     FROM queries q
     LEFT JOIN (
       SELECT query, COUNT(*) AS cnt
       FROM search_events
       WHERE searched_at >= NOW() - INTERVAL '1 second' * $1
       GROUP BY query
     ) recent ON recent.query = q.query
     WHERE LOWER(q.query) LIKE $2
     LIMIT 50`,
    [windowSeconds, `${normalized}%`]
  );

  return result.rows.map((row: { query: string; historical_count: string; recent_count: string }) => {
    const historicalCount = parseInt(row.historical_count, 10);
    const recentCount = parseInt(row.recent_count, 10);
    const score =
      historyW * Math.log1p(historicalCount) + recencyW * recentCount;
    return { query: row.query, score };
  });
}
