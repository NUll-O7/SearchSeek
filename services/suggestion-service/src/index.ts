import Fastify from "fastify";
import {
  MIN_PREFIX_LENGTH,
  MAX_SUGGESTIONS,
  config,
  routeCache,
  getHashRing,
} from "@typeahead/shared";
import type { CacheDebugResponse, SuggestResponse } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";
import {
  getSuggestionsFromCache,
  getSuggestionsFromDb,
  populateCache,
  fetchTrendingScores,
} from "./suggester.js";

const PORT = parseInt(process.env.SUGGESTION_PORT ?? "3001", 10);

const app = Fastify({ logger: true });

app.get("/health", async () => ({ status: "ok", service: "suggestion-service" }));

app.get("/metrics", async (_req, reply) => {
  const hit = metrics.getSnapshot().counters["cache_hits_total"] ?? 0;
  const miss = metrics.getSnapshot().counters["cache_misses_total"] ?? 0;
  const total = hit + miss;
  metrics.setGauge("cache_hit_rate", total > 0 ? hit / total : 0);
  return reply.type("text/plain").send(metrics.toPrometheusText());
});

/**
 * GET /suggest?q=<prefix>&mode=base|trending
 * Core read path — optimized for low latency via cache-first lookup.
 */
app.get<{ Querystring: { q?: string; mode?: string } }>("/suggest", async (req, reply) => {
  const start = performance.now();
  const prefix = (req.query.q ?? "").trim();
  const mode = req.query.mode === "trending" ? "trending" : "base";

  if (prefix.length < MIN_PREFIX_LENGTH) {
    return reply.send({
      suggestions: [],
      source: "cache",
      latencyMs: 0,
      mode,
    } satisfies SuggestResponse);
  }

  let suggestions;
  let source: "cache" | "database" = "cache";

  const cached = await getSuggestionsFromCache(prefix);
  if (cached.hit) {
    suggestions = cached.suggestions;
  } else {
    suggestions = await getSuggestionsFromDb(prefix);
    source = "database";
    // Async cache warm — don't block response; but we await here for simplicity in local dev.
    await populateCache(prefix, suggestions);
  }

  // Trending mode re-ranks the candidate set using recency-aware scores.
  if (mode === "trending" && suggestions.length > 0) {
    const scores = await fetchTrendingScores(prefix);
    suggestions = suggestions
      .map((s) => ({
        ...s,
        score: scores.get(s.query.toLowerCase()) ?? s.count,
      }))
      .sort((a, b) => (b.score ?? b.count) - (a.score ?? a.count))
      .slice(0, MAX_SUGGESTIONS);
  }

  const latencyMs = performance.now() - start;
  metrics.observeLatency("suggest_latency", latencyMs);
  metrics.increment("suggest_requests_total");

  return reply.send({
    suggestions,
    source,
    latencyMs: Math.round(latencyMs * 100) / 100,
    mode,
  } satisfies SuggestResponse);
});

/**
 * GET /cache/debug?prefix=<prefix>
 * Explains consistent-hash routing and hit/miss for a given prefix — viva/debug tool.
 */
app.get<{ Querystring: { prefix?: string } }>("/cache/debug", async (req, reply) => {
  const prefix = (req.query.prefix ?? "").trim();
  if (!prefix) {
    return reply.status(400).send({ error: "prefix query parameter required" });
  }

  const routed = routeCache(prefix);
  const ring = getHashRing();

  let cacheStatus: "hit" | "miss" = "miss";
  let cachedValue = null;

  try {
    const raw = await routed.client.get(routed.cacheKey);
    if (raw) {
      cacheStatus = "hit";
      cachedValue = JSON.parse(raw);
    }
  } catch {
    cacheStatus = "miss";
  }

  const response: CacheDebugResponse = {
    prefix,
    cacheKey: routed.cacheKey,
    owningNode: {
      id: routed.nodeId,
      index: routed.nodeIndex,
      redisUrl: routed.redisUrl,
    },
    hashLookup: {
      keyHash: routed.lookup.hash,
      ringPosition: routed.lookup.ringPosition,
    },
    cacheStatus,
    cachedValue,
    ringDistribution: ring.getDistribution(),
    allNodes: config.redisCacheNodeUrls.map((url: string, index: number) => ({
      id: `cache-node-${index}`,
      index,
      redisUrl: url,
    })),
  };

  console.log(
    `[hash-ring] prefix="${prefix}" key="${routed.cacheKey}" -> node=${routed.nodeId} ` +
      `(hash=${routed.lookup.hash}, pos=${routed.lookup.ringPosition}) status=${cacheStatus}`
  );

  return reply.send(response);
});

app.listen({ port: PORT, host: "0.0.0.0" }).then(() => {
  console.log(`[suggestion-service] listening on :${PORT}`);
});
