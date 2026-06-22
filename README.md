# Search Typeahead System

A distributed-systems-style search typeahead implementation designed for HLD (High-Level Design) coursework. The system demonstrates **read/write path separation**, **consistent-hash cache routing**, **async batched writes**, **trending-aware ranking**, and **observability** — all runnable locally via Docker Compose.

---

## 1. Project Overview

Users type in a search box and receive up to **10 prefix-matched suggestions** ranked by popularity (base mode) or recency-weighted trending score (trending mode). Submitting a search returns immediately (`{ "message": "Searched" }`) while query counts are updated asynchronously through a batch writer.

The architecture is a **modular monorepo** with independently deployable services, not a single monolithic backend.

---

## 2. Why This Architecture

| Principle | How we demonstrate it |
|-----------|----------------------|
| **Separation of concerns** | Suggestion (read), Search (write emit), Trending (ranking), Batch Writer (persistence) are separate processes |
| **Read/write split** | `/suggest` is cache-first; `/search` publishes events without touching the DB |
| **Independent scaling** | Each service has its own port, metrics, and scaling boundary |
| **Cache distribution** | 3 logical Redis nodes routed via consistent hashing |
| **Write amplification reduction** | Batch writer coalesces duplicate queries before DB flush |
| **Trending isolation** | Recency scoring lives in `trending-service`, not mixed into suggest SQL |
| **Observability** | Per-service metrics + aggregated `/metrics` with p95 latency |

---

## 3. Folder Structure

```
HLD/
├── apps/
│   ├── api-gateway/          # Public API entry (CORS, routing, metrics aggregation)
│   └── web/                  # React + Vite frontend
├── services/
│   ├── suggestion-service/   # GET /suggest, GET /cache/debug — read path
│   ├── search-service/       # POST /search — write path event publisher
│   └── trending-service/     # GET /trending, internal scoring
├── workers/
│   └── batch-writer/         # Redis Stream consumer, batch DB flush
├── packages/
│   ├── hash-ring/            # Consistent hashing implementation
│   ├── shared/               # Types, config, DB/Redis clients, cache router
│   └── metrics/              # Latency histograms, counters, Prometheus text
├── infra/docker/
│   └── init.sql              # PostgreSQL schema
├── scripts/
│   ├── load-dataset.ts       # Seed script
│   └── data/queries.json     # Optional custom dataset
├── docs/
│   └── architecture.md       # Mermaid diagrams and flows
├── docker-compose.yml
└── package.json              # npm workspaces root
```

---

## 4. Tech Stack and Rationale

| Technology | Role | Why chosen |
|------------|------|------------|
| **React + Vite + TypeScript** | Frontend | Fast dev server, type-safe UI, standard for modern SPAs |
| **Tailwind CSS** | Styling | Utility-first, rapid polished UI without CSS boilerplate |
| **Node.js + TypeScript** | Backend services | Single language across stack; strong async I/O for event-driven writes |
| **Fastify** | HTTP framework | Lower overhead than Express; schema-friendly; good for microservices |
| **PostgreSQL** | Durable store | ACID guarantees for query counts; `ILIKE` prefix index for cache-miss fallback |
| **Redis (×3)** | Distributed cache | Sub-ms reads; 3 instances simulate independent cache shards |
| **Redis Streams** | Event bus | Simpler local setup than RabbitMQ; durable consumer groups; still async decoupling |
| **Docker Compose** | Local orchestration | One command for Postgres + 4 Redis instances |
| **npm workspaces** | Monorepo | Shared packages without publishing; clear module boundaries |

**Why Redis Streams over RabbitMQ?** Both satisfy async write decoupling. Redis Streams shares the Redis ecosystem already required for caching, reducing local infra complexity. RabbitMQ would be preferred at higher message volumes with complex routing — documented as a future swap.

---

## 5. Setup Instructions

### Prerequisites

- Node.js ≥ 20
- Docker & Docker Compose

### Quick Start

```bash
# 1. Clone and install
npm install

# 2. Copy environment file
cp .env.example .env

# 3. Start infrastructure (Postgres + Redis)
docker compose up -d

# 4. Wait for Postgres healthy, then seed data
npm run load-dataset

# 5. Start all services + frontend
npm run dev
```

Open **http://localhost:5173** (frontend). API gateway: **http://localhost:3000**.

### Build for production

```bash
npm run build
```

---

## 6. Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `GATEWAY_PORT` | `3000` | API gateway port |
| `SUGGESTION_SERVICE_URL` | `http://localhost:3001` | Suggestion service upstream |
| `SEARCH_SERVICE_URL` | `http://localhost:3002` | Search service upstream |
| `TRENDING_SERVICE_URL` | `http://localhost:3003` | Trending service upstream |
| `DATABASE_URL` | `postgresql://typeahead:typeahead@localhost:5432/typeahead` | PostgreSQL connection |
| `REDIS_CACHE_NODES` | `redis://localhost:6380,redis://localhost:6381,redis://localhost:6382` | Comma-separated cache nodes |
| `REDIS_STREAM_URL` | `redis://localhost:6379` | Event stream Redis |
| `HASH_RING_VIRTUAL_NODES` | `128` | Virtual nodes per physical cache node |
| `BATCH_FLUSH_INTERVAL_MS` | `5000` | Periodic flush interval |
| `BATCH_FLUSH_THRESHOLD` | `50` | Events before threshold flush |
| `TRENDING_WINDOW_SECONDS` | `3600` | Recency window for trending |
| `TRENDING_RECENCY_WEIGHT` | `0.6` | Weight for recent activity |
| `TRENDING_HISTORY_WEIGHT` | `0.4` | Weight for historical count (log-scaled) |
| `SUGGEST_CACHE_TTL_SECONDS` | `300` | Cache entry TTL |
| `VITE_API_URL` | `http://localhost:3000` | Frontend API base URL |

---

## 7. Dataset Loading

```bash
npm run load-dataset
```

**Strategies:**

1. **Built-in default** — 50 tech/search terms with realistic count skew (used when no custom file exists).
2. **Custom JSON** — Place `scripts/data/queries.json`:
   ```json
   [{ "query": "react", "count": 22100 }]
   ```

The script truncates and re-seeds `queries` table (idempotent re-runs).

---

## 8. API Documentation

### `GET /suggest?q=<prefix>&mode=base|trending`

Returns prefix-matched suggestions (max 10).

**Example:**
```bash
curl "http://localhost:3000/suggest?q=rea"
```

**Response:**
```json
{
  "suggestions": [
    { "query": "react", "count": 22100 },
    { "query": "react native", "count": 9800 }
  ],
  "source": "cache",
  "latencyMs": 2.14,
  "mode": "base"
}
```

### `POST /search`

Records a search asynchronously.

**Request:**
```json
{ "query": "react hooks" }
```

**Response:**
```json
{ "message": "Searched", "query": "react hooks" }
```

### `GET /cache/debug?prefix=<prefix>`

Shows consistent-hash routing and cache hit/miss.

**Example:**
```bash
curl "http://localhost:3000/cache/debug?prefix=rea"
```

**Response:**
```json
{
  "prefix": "rea",
  "cacheKey": "suggest:rea",
  "owningNode": { "id": "cache-node-1", "index": 1, "redisUrl": "redis://localhost:6381" },
  "hashLookup": { "keyHash": 2847193041, "ringPosition": 87 },
  "cacheStatus": "hit",
  "cachedValue": [{ "query": "react", "count": 22100 }],
  "ringDistribution": { "cache-node-0": 128, "cache-node-1": 128, "cache-node-2": 128 },
  "allNodes": [...]
}
```

### `GET /trending`

Returns top trending queries.

### `GET /metrics`

Aggregated Prometheus-style metrics from all services (includes `suggest_latency_ms_p95`, `cache_hit_rate`, `batch_compression_ratio`).

---

## 9. Suggest Flow

1. User types prefix → frontend debounces 300ms → `GET /suggest?q=...`
2. Gateway proxies to **suggestion-service**
3. **Cache router** hashes `suggest:{prefix}` → picks owning Redis node
4. **Cache HIT** → return cached JSON list
5. **Cache MISS** → PostgreSQL `ILIKE 'prefix%'` ordered by `count DESC LIMIT 10`
6. Populate cache with TTL; return response with `source` field
7. If `mode=trending`, re-rank via **trending-service** internal scores

---

## 10. Search Submission Flow

1. User presses Enter → `POST /search { query }`
2. Gateway → **search-service**
3. Search service publishes event to **Redis Stream** (`search:events`)
4. Returns `{ "message": "Searched" }` immediately (< 5ms target)
5. **batch-writer** consumes events, aggregates counts in memory
6. On interval (5s) or threshold (50 events) → batch UPSERT to PostgreSQL
7. Cache invalidation (`suggest:*` keys deleted) → next suggest refreshes counts

---

## 11. Cache Routing Explanation

Each prefix maps to cache key `suggest:{normalizedPrefix}`. The **consistent hash ring** determines which of the 3 Redis instances owns that key. This distributes hot prefixes (e.g., `"r"`, `"re"`, `"rea"`) across nodes instead of overloading one.

On cache miss, PostgreSQL is queried and the result is written to the **owning node only**.

---

## 12. Consistent Hashing Explanation

- **Ring**: Each physical node has 128 virtual nodes placed on a hash ring (SHA-256 based positions).
- **Lookup**: Hash the cache key → walk clockwise to first vnode ≥ hash (wrap if needed).
- **Why not modulo?** Adding/removing a node with `hash % N` remaps ~all keys. Consistent hashing moves only ~1/N keys.
- **Debug**: `GET /cache/debug` and server logs show `prefix → node` mapping.

See `packages/hash-ring/src/index.ts` for implementation with design comments.

---

## 13. Batch Write Explanation

| Without batching | With batching |
|------------------|---------------|
| 1000 searches for "react" = 1000 DB UPDATEs | 1000 events → 1 UPSERT `count += 1000` |

- **Aggregation**: In-memory `Map<query, count>` in batch-writer
- **Flush triggers**: 5-second timer OR 50 events threshold
- **Compression ratio**: `totalEventsIngested / totalDbWrites` exposed in metrics
- **Trade-off**: Counts are eventually consistent (up to 5s delay); acceptable for typeahead ranking

---

## 14. Trending / Ranking Explanation

**Base mode**: `ORDER BY count DESC` — all-time popularity.

**Trending mode**:
```
score = 0.4 × ln(1 + historicalCount) + 0.6 × recentCount
```
- `recentCount` = searches in last 3600 seconds (from `search_events` table)
- `ln(1 + count)` dampens permanently dominant queries
- Short spikes can rise without erasing historical signal

---

## 15. Metrics and Performance

Access: `curl http://localhost:3000/metrics`

| Metric | Meaning |
|--------|---------|
| `suggest_latency_ms_p95` | 95th percentile suggest latency |
| `cache_hits_total` / `cache_misses_total` | Cache effectiveness |
| `cache_hit_rate` | Gauge: hits / (hits + misses) |
| `db_reads_total` / `db_writes_total` | Storage load |
| `batch_compression_ratio` | Events coalesced per DB write |
| `search_submit_latency_ms_p95` | Write path acknowledgement latency |

---

## 16. Stress, Load, Assumptions, and Trade-offs

### Assumed Load Profile

| Dimension | Assumption |
|-----------|------------|
| Read QPS | 500–2000 `/suggest` (typeahead is read-heavy) |
| Write QPS | 50–200 `/search` |
| Read:Write ratio | ~10:1 |
| Hot-prefix skew | Top 5 prefixes ("r", "re", "p", "py", "d") serve ~30% of suggest traffic |
| Cache hit rate | 70–85% after warm-up (5-min TTL, prefix locality) |
| Dataset size | 10K–100K unique queries (demo: 50 seeded) |
| Memory per cache node | ~50–200 MB (prefix-keyed JSON lists, not full trie) |

### Flush Assumptions

- 5s interval → max 5s staleness on counts
- Threshold 50 → burst of 50+ searches triggers early flush
- Single batch-writer instance (scale horizontally with consumer group partitioning in production)

### Failure Assumptions

| Failure | Behavior |
|---------|----------|
| Cache node down | Degrade to PostgreSQL (cache miss path) |
| Batch writer down | Searches still acknowledged; counts lag until recovery |
| Redis Stream backlog | Events persist; at-least-once replay on restart |
| PostgreSQL slow | Suggest latency rises on cache miss; no user-facing search failure |

### Spike Handling

- Search spikes buffered in Redis Stream (not DB)
- Batch aggregation collapses duplicate queries
- Coarse cache invalidation on flush prevents stale ranking

### Bottlenecks

1. **PostgreSQL prefix scan** on cold cache (mitigated by TTL caching)
2. **Single batch-writer** (partition stream by query hash for scale-out)
3. **Coarse cache invalidation** (simple but causes temporary hit-rate dip after flush)

### Horizontal Scaling Notes

- **suggestion-service**: Stateless; scale replicas behind load balancer
- **search-service**: Stateless; scale for event publish throughput
- **batch-writer**: Scale consumers in same Redis consumer group
- **Cache nodes**: Add physical node + rebalance (~1/N key migration with consistent hashing)
- **trending-service**: Read replicas or materialized trending table for high QPS

### Consistency Trade-offs

- **Eventual consistency** on counts (seconds-level delay)
- **At-least-once** event delivery with idempotent UPSERT
- **Cache TTL** may serve slightly stale suggestions between flush and repopulation

---

## 17. Known Limitations

- No authentication or rate limiting
- Cache invalidation is coarse (all `suggest:*` keys) not per-prefix surgical
- Trending uses PostgreSQL aggregation, not a precomputed real-time leaderboard
- No full-text fuzzy matching (strict prefix only)
- Single-machine Docker demo, not Kubernetes deployment manifests
- `search_events` capped at 10 rows per query per flush to limit demo table growth

---

## 18. Future Improvements

- [x] ~~Per-prefix cache invalidation on batch flush~~ ✅ _implemented — surgical `DEL suggest:{prefix}` per flushed query; eliminates O(N) `KEYS` scan_
- [ ] Redis trie or compressed prefix index for sub-ms misses at scale
- [ ] RabbitMQ/Kafka for higher-throughput event bus
- [ ] Kubernetes Helm charts with HPA per service
- [x] ~~Rate limiting and abuse protection on gateway~~ ✅ _implemented — `@fastify/rate-limit`: 100 req/min suggest, 30 req/min search, 429 + Retry-After_
- [ ] Personalization layer (user-specific suggestion boost)
- [ ] Integration tests with Testcontainers
- [ ] Grafana dashboard for metrics scraping
- [x] ~~Input sanitisation on gateway~~ ✅ _implemented — preHandler strips control chars, enforces 100-char max, rejects empty_
- [x] ~~Composite /health endpoint~~ ✅ _implemented — gateway fans out to all upstream /health, returns ok/degraded_
- [x] ~~Autocannon benchmark and stress-test script~~ ✅ _implemented — `npm run benchmark`: 5 phases, p50/p95/p99, writes benchmark-results.json_

---

## License

MIT — college project use.
