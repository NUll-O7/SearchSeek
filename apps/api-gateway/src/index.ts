import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { config } from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";

/**
 * API Gateway — single public entry point for the frontend.
 *
 * WHY a gateway?
 * - Hides internal service topology from clients.
 * - Central place for CORS, rate limiting, input sanitisation, and routing.
 * - Each backend service can scale/deploy independently behind stable URLs.
 *
 * Improvements implemented here:
 *  [2] Rate limiting  — @fastify/rate-limit (100/min suggest, 30/min search)
 *  [3] Input sanitisation — preHandler hook strips control chars, enforces max length
 *  [4] Composite /health — fans out to all upstreams, returns degraded/ok
 */

const app = Fastify({ logger: true });

await app.register(cors, { origin: true });

/* ── [2] Rate limiting ────────────────────────────────────────────────────
 * WHY: Prevents a single abusive client from monopolising suggest latency
 * or flooding the Redis Stream with fake searches.
 * Limits are intentionally generous for a demo (100/min suggest, 30/min search)
 * — production would tune per observed traffic profile.
 * ──────────────────────────────────────────────────────────────────────── */
await app.register(rateLimit, {
  global: false, // per-route config below; no global limit
  allowList: ["127.0.0.1", "::1", "::ffff:127.0.0.1"], // skip rate limiting for localhost (benchmarking)
});

/* ── [3] Input sanitisation — preHandler hook ─────────────────────────────
 * Strips ASCII control characters (0x00–0x1F except 0x09 tab, 0x0A LF, 0x0D CR),
 * trims whitespace, and enforces a 100-character max on q / query params.
 * Returns 400 before the request reaches any upstream service.
 * ──────────────────────────────────────────────────────────────────────── */
const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const MAX_QUERY_LENGTH = 100;

app.addHook("preHandler", async (req, reply) => {
  // Sanitise querystring param `q` (suggest / cache/debug)
  const qs = req.query as Record<string, string | undefined>;
  if (typeof qs.q === "string") {
    const cleaned = qs.q.replace(CONTROL_CHARS, "").trim();
    if (cleaned.length > MAX_QUERY_LENGTH) {
      return reply.status(400).send({
        error: "Query too long",
        message: `'q' must be ≤ ${MAX_QUERY_LENGTH} characters`,
      });
    }
    qs.q = cleaned;
  }
  if (typeof qs.prefix === "string") {
    const cleaned = qs.prefix.replace(CONTROL_CHARS, "").trim();
    if (cleaned.length > MAX_QUERY_LENGTH) {
      return reply.status(400).send({
        error: "Query too long",
        message: `'prefix' must be ≤ ${MAX_QUERY_LENGTH} characters`,
      });
    }
    qs.prefix = cleaned;
  }

  // Sanitise POST body `query` field (search endpoint)
  const body = req.body as Record<string, unknown> | null | undefined;
  if (body && typeof body.query === "string") {
    const cleaned = body.query.replace(CONTROL_CHARS, "").trim();
    if (cleaned.length === 0) {
      return reply.status(400).send({ error: "query must not be empty" });
    }
    if (cleaned.length > MAX_QUERY_LENGTH) {
      return reply.status(400).send({
        error: "Query too long",
        message: `'query' must be ≤ ${MAX_QUERY_LENGTH} characters`,
      });
    }
    body.query = cleaned;
  }
});

/* ── [4] Composite /health — fan-out to all upstreams ────────────────────
 * Returns { status: "ok"|"degraded", services: { ... } }
 * A service is "down" if its /health endpoint is unreachable within 5 s.
 * "degraded" overall status makes it easy to spot partial outages at a glance.
 * ──────────────────────────────────────────────────────────────────────── */
async function checkUpstream(_name: string, baseUrl: string): Promise<{
  status: "ok" | "down";
  detail?: string;
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${baseUrl}/health`, { signal: controller.signal });
    clearTimeout(timeout);
    return res.ok ? { status: "ok" } : { status: "down", detail: `HTTP ${res.status}` };
  } catch (err) {
    clearTimeout(timeout);
    return { status: "down", detail: err instanceof Error ? err.message : String(err) };
  }
}

app.get("/health", async () => {
  const [suggestion, search, trending, batchWriter] = await Promise.all([
    checkUpstream("suggestion", config.suggestionServiceUrl),
    checkUpstream("search", config.searchServiceUrl),
    checkUpstream("trending", config.trendingServiceUrl),
    checkUpstream("batch-writer", "http://localhost:3004"),
  ]);

  const services = { suggestion, search, trending, "batch-writer": batchWriter };
  const allOk = Object.values(services).every((s) => s.status === "ok");

  return {
    status: allOk ? "ok" : "degraded",
    service: "api-gateway",
    upstreams: {
      suggestion: config.suggestionServiceUrl,
      search: config.searchServiceUrl,
      trending: config.trendingServiceUrl,
    },
    services,
  };
});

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
app.get<{ Querystring: { q?: string; mode?: string } }>(
  "/suggest",
  {
    config: {
      // [2] Rate limit: 100 suggest requests per minute per IP
      rateLimit: {
        max: 100,
        timeWindow: "1 minute",
        errorResponseBuilder: (_req, context) => ({
          statusCode: 429,
          error: "Too Many Requests",
          message: `Rate limit exceeded for /suggest — max ${context.max} req/min. Retry after ${context.after}.`,
        }),
      },
    },
  },
  async (req, reply) => {
    const params = new URLSearchParams();
    if (req.query.q) params.set("q", req.query.q);
    if (req.query.mode) params.set("mode", req.query.mode);

    const url = `${config.suggestionServiceUrl}/suggest?${params}`;
    const res = await proxyGet(url);
    const data = await res.json();
    return reply.status(res.status).send(data);
  }
);

/** POST /search — routes to search-service */
app.post<{ Body: { query?: string } }>(
  "/search",
  {
    config: {
      // [2] Rate limit: 30 search submissions per minute per IP
      rateLimit: {
        max: 30,
        timeWindow: "1 minute",
        errorResponseBuilder: (_req, context) => ({
          statusCode: 429,
          error: "Too Many Requests",
          message: `Rate limit exceeded for /search — max ${context.max} req/min. Retry after ${context.after}.`,
        }),
      },
    },
  },
  async (req, reply) => {
    const url = `${config.searchServiceUrl}/search`;
    const res = await proxyPost(url, req.body);
    const data = await res.json();
    return reply.status(res.status).send(data);
  }
);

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
