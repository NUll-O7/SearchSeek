import Fastify from "fastify";
import cors from "@fastify/cors";
import { config } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";

/**
 * API Gateway — single public entry point for the frontend.
 *
 * WHY a gateway?
 * - Hides internal service topology from clients.
 * - Central place for CORS, rate limiting (future), and request routing.
 * - Each backend service can scale/deploy independently behind stable URLs.
 */

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: true,
});

app.get("/health", async () => ({
  status: "ok",
  service: "api-gateway",
  upstreams: {
    suggestion: config.suggestionServiceUrl,
    search: config.searchServiceUrl,
    trending: config.trendingServiceUrl,
  },
}));

/** Aggregate metrics from all services for a single observability endpoint. */
app.get("/metrics", async (_req, reply) => {
  const services = [
    config.suggestionServiceUrl,
    config.searchServiceUrl,
    config.trendingServiceUrl,
    "http://localhost:3004",
  ];

  const chunks: string[] = ["# gateway metrics", metrics.toPrometheusText()];

  for (const base of services) {
    try {
      const res = await fetch(`${base}/metrics`);
      if (res.ok) {
        chunks.push(`# from ${base}`);
        chunks.push(await res.text());
      }
    } catch {
      chunks.push(`# ${base} unreachable`);
    }
  }

  return reply.type("text/plain").send(chunks.join("\n"));
});

async function proxyGet(url: string): Promise<Response> {
  const start = performance.now();
  const res = await fetch(url);
  metrics.observeLatency("gateway_proxy_latency", performance.now() - start);
  return res;
}

async function proxyPost(url: string, body: unknown): Promise<Response> {
  const start = performance.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  metrics.observeLatency("gateway_proxy_latency", performance.now() - start);
  return res;
}

/** GET /suggest?q=<prefix> — routes to suggestion-service */
app.get<{ Querystring: { q?: string; mode?: string } }>("/suggest", async (req, reply) => {
  const params = new URLSearchParams();
  if (req.query.q) params.set("q", req.query.q);
  if (req.query.mode) params.set("mode", req.query.mode);

  const url = `${config.suggestionServiceUrl}/suggest?${params}`;
  const res = await proxyGet(url);
  const data = await res.json();
  return reply.status(res.status).send(data);
});

/** POST /search — routes to search-service */
app.post<{ Body: { query?: string } }>("/search", async (req, reply) => {
  const url = `${config.searchServiceUrl}/search`;
  const res = await proxyPost(url, req.body);
  const data = await res.json();
  return reply.status(res.status).send(data);
});

/** GET /cache/debug?prefix=<prefix> — routes to suggestion-service debug endpoint */
app.get<{ Querystring: { prefix?: string } }>("/cache/debug", async (req, reply) => {
  const params = new URLSearchParams();
  if (req.query.prefix) params.set("prefix", req.query.prefix);

  const url = `${config.suggestionServiceUrl}/cache/debug?${params}`;
  const res = await proxyGet(url);
  const data = await res.json();
  return reply.status(res.status).send(data);
});

/** GET /trending — routes to trending-service */
app.get("/trending", async (_req, reply) => {
  const url = `${config.trendingServiceUrl}/trending`;
  const res = await proxyGet(url);
  const data = await res.json();
  return reply.status(res.status).send(data);
});

app.listen({ port: config.gatewayPort, host: "0.0.0.0" }).then(() => {
  console.log(`[api-gateway] listening on :${config.gatewayPort}`);
});
