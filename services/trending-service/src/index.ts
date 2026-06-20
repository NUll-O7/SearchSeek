import Fastify from "fastify";
import type { TrendingResponse } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";
import { computeTrendingScores, computePrefixScores } from "./scorer.js";

const PORT = parseInt(process.env.TRENDING_PORT ?? "3003", 10);

const app = Fastify({ logger: true });

app.get("/health", async () => ({ status: "ok", service: "trending-service" }));

app.get("/metrics", async (_req, reply) => {
  return reply.type("text/plain").send(metrics.toPrometheusText());
});

/** Public trending list for frontend sidebar. */
app.get("/trending", async (_req, reply) => {
  const start = performance.now();
  const trending = await computeTrendingScores(15);
  metrics.observeLatency("trending_latency", performance.now() - start);
  metrics.increment("trending_requests_total");

  return reply.send({ trending } satisfies TrendingResponse);
});

/**
 * Internal endpoint — suggestion-service calls this for trending-aware re-rank.
 * Not exposed via gateway to keep ranking logic encapsulated.
 */
app.get<{ Querystring: { prefix?: string } }>("/internal/scores", async (req, reply) => {
  const prefix = (req.query.prefix ?? "").trim();
  if (!prefix) {
    return reply.status(400).send({ error: "prefix required" });
  }

  const scores = await computePrefixScores(prefix);
  return reply.send({ scores });
});

app.listen({ port: PORT, host: "0.0.0.0" }).then(() => {
  console.log(`[trending-service] listening on :${PORT}`);
});
