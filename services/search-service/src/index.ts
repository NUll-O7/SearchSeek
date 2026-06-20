import Fastify from "fastify";
import type { SearchRequest, SearchResponse } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";
import { publishSearchEvent } from "./publisher.js";

const PORT = parseInt(process.env.SEARCH_PORT ?? "3002", 10);

const app = Fastify({ logger: true });

app.get("/health", async () => ({ status: "ok", service: "search-service" }));

app.get("/metrics", async (_req, reply) => {
  return reply.type("text/plain").send(metrics.toPrometheusText());
});

/**
 * POST /search
 * Fast acknowledgement path — persists via async event, not inline DB write.
 */
app.post<{ Body: SearchRequest }>("/search", async (req, reply) => {
  const start = performance.now();
  const body = req.body as SearchRequest;
  const query = body?.query?.trim();

  if (!query) {
    return reply.status(400).send({ error: "query is required" });
  }

  // Emit event; do not await downstream batch processing.
  await publishSearchEvent(query);

  const latencyMs = performance.now() - start;
  metrics.observeLatency("search_submit_latency", latencyMs);
  metrics.increment("search_requests_total");

  return reply.send({
    message: "Searched",
    query,
  } satisfies SearchResponse);
});

app.listen({ port: PORT, host: "0.0.0.0" }).then(() => {
  console.log(`[search-service] listening on :${PORT}`);
});
