# Architecture Documentation

This document describes the Search Typeahead System architecture with diagrams, request flows, and HLD rationale.

---

## High-Level Architecture

```mermaid
flowchart TB
    subgraph Client
        WEB[React Web App<br/>:5173]
    end

    subgraph Gateway
        GW[API Gateway<br/>:3000]
    end

    subgraph ReadPath["Read Path"]
        SS[Suggestion Service<br/>:3001]
        TS[Trending Service<br/>:3003]
    end

    subgraph WritePath["Write Path"]
        SRCH[Search Service<br/>:3002]
        BW[Batch Writer<br/>:3004]
    end

    subgraph CacheLayer["Distributed Cache (Consistent Hash)"]
        R1[(Redis Cache 1<br/>:6380)]
        R2[(Redis Cache 2<br/>:6381)]
        R3[(Redis Cache 3<br/>:6382)]
    end

    subgraph EventBus
        RS[(Redis Streams<br/>:6379)]
    end

    subgraph Storage
        PG[(PostgreSQL<br/>:5432)]
    end

    WEB -->|GET /suggest, POST /search| GW
    GW --> SS
    GW --> SRCH
    GW --> TS

    SS -->|hash ring route| R1
    SS -->|hash ring route| R2
    SS -->|hash ring route| R3
    SS -->|cache miss| PG
    SS -.->|trending mode| TS
    TS --> PG

    SRCH -->|XADD search:events| RS
    RS -->|XREADGROUP| BW
    BW -->|batch UPSERT| PG
    BW -->|invalidate suggest:*| R1
    BW -->|invalidate suggest:*| R2
    BW -->|invalidate suggest:*| R3
```

---

## Request Flow Overview

```mermaid
flowchart LR
    subgraph Reads
        A[User types] --> B[Debounce 300ms]
        B --> C[GET /suggest]
        C --> D{Cache hit?}
        D -->|Yes| E[Return cached top 10]
        D -->|No| F[PostgreSQL prefix query]
        F --> G[Warm cache on owning node]
        G --> E
    end

    subgraph Writes
        H[User submits search] --> I[POST /search]
        I --> J[Publish Redis Stream event]
        J --> K[Return Searched immediately]
        K --> L[Batch writer aggregates]
        L --> M[Periodic/threshold flush]
        M --> N[UPSERT counts + invalidate cache]
    end
```

---

## `/suggest` Sequence Diagram

```mermaid
sequenceDiagram
    participant U as User Browser
    participant G as API Gateway
    participant S as Suggestion Service
    participant H as Hash Ring
    participant C as Redis Cache Node
    participant D as PostgreSQL
    participant T as Trending Service

    U->>G: GET /suggest?q=rea&mode=base
    G->>S: Proxy request
    S->>H: routeCache("rea") → cache-node-1
    H-->>S: cacheKey=suggest:rea, node index

    S->>C: GET suggest:rea
    alt Cache HIT
        C-->>S: JSON suggestions
        S-->>G: { suggestions, source: "cache" }
    else Cache MISS
        C-->>S: null
        S->>D: SELECT ... WHERE query ILIKE 'rea%' ORDER BY count DESC LIMIT 10
        D-->>S: rows
        S->>C: SETEX suggest:rea TTL JSON
        S-->>G: { suggestions, source: "database" }
    end

    opt mode=trending
        S->>T: GET /internal/scores?prefix=rea
        T->>D: Aggregate recent + historical scores
        T-->>S: scores map
        S->>S: Re-rank suggestions by trending score
    end

    G-->>U: SuggestResponse
```

---

## `/search` Sequence Diagram

```mermaid
sequenceDiagram
    participant U as User Browser
    participant G as API Gateway
    participant S as Search Service
    participant R as Redis Streams
    participant B as Batch Writer
    participant D as PostgreSQL
    participant C as Redis Cache Nodes

    U->>G: POST /search { query: "react" }
    G->>S: Proxy request
    S->>R: XADD search:events { query, timestamp }
    R-->>S: event id
    S-->>G: { message: "Searched" }
    G-->>U: Immediate response

    Note over U,S: User does NOT wait for DB write

    loop Consume loop
        B->>R: XREADGROUP search:events
        R-->>B: batch of events
        B->>B: Aggregate in memory Map
    end

    alt Threshold or timer
        B->>D: BEGIN; UPSERT queries; INSERT search_events; COMMIT
        D-->>B: OK
        B->>C: DEL suggest:* (all cache nodes)
        B->>R: XACK events
    end
```

---

## Consistent Hash Routing

```mermaid
flowchart TD
    A[Prefix: rea] --> B[cacheKey = suggest:rea]
    B --> C[SHA-256 hash → ring position]
    C --> D[Walk clockwise on ring]
    D --> E{First vnode ≥ hash?}
    E -->|Yes| F[Owning node: cache-node-N]
    E -->|No wrap| G[First vnode on ring]
    F --> H[Redis client for node N]
    G --> H
    H --> I[GET/SETEX on that node only]
```

### Why consistent hashing here?

| Approach | Add node behavior | Hot-spot risk |
|----------|-------------------|---------------|
| `hash % N` | ~100% keys remap | High without vnodes |
| **Consistent hashing** | ~1/N keys remap | Low with 128 vnodes/node |

The hash ring lives in `packages/hash-ring`. The cache router in `packages/shared` binds ring lookups to physical Redis URLs from `REDIS_CACHE_NODES`.

**Example log output:**
```
[hash-ring] prefix="rea" key="suggest:rea" -> node=cache-node-1 (hash=2847193041, pos=87) status=hit
```

---

## Batch Write Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Consuming: Worker starts
    Consuming --> Aggregating: Event received
    Aggregating --> Aggregating: Increment Map count
    Aggregating --> Flushing: threshold ≥ 50 OR timer 5s
    Flushing --> DBWrite: BEGIN transaction
    DBWrite --> CacheInvalidate: COMMIT
    CacheInvalidate --> Consuming: Clear pending Map
    Flushing --> Aggregating: ROLLBACK on error
```

### Write reduction evidence

Metrics expose `batch_compression_ratio = totalEventsIngested / totalDbWrites`.

Example: 500 events for 10 unique queries → 1 flush → ratio ≈ 500:1 for that window.

### Failure trade-off

Events are ACKed after in-memory aggregation. If flush fails, counts are lost from the pending buffer but events are already ACKed. Production would ACK **after** successful flush or use idempotent event IDs — documented as a demo simplification.

---

## Trending Lifecycle

```mermaid
flowchart TD
    A[Search submitted] --> B[Batch writer flush]
    B --> C[INSERT search_events rows]
    C --> D[Trending window: last 3600s]
    D --> E[computeTrendingScores SQL]
    E --> F["score = 0.4×ln(1+history) + 0.6×recent"]
    F --> G[GET /trending for UI]
    F --> H[GET /internal/scores for suggest re-rank]
```

### Why separate trending service?

- Prevents suggestion SQL from becoming a complex ranking monolith
- Trending can be scaled/refreshed independently (e.g., materialized view cron)
- `log1p(historical)` prevents permanent dominance by stale mega-queries

---

## HLD Principles Demonstrated

| HLD Principle | Implementation |
|---------------|----------------|
| **Modularity** | 6 deployable units: gateway, 3 services, 1 worker, 1 web app |
| **Separation of concerns** | Read, write, ranking, persistence each isolated |
| **Independent scaling boundaries** | Each service has own port, process, metrics |
| **Cache distribution** | 3 Redis nodes + consistent hashing |
| **Async/batched writes** | Redis Streams + batch writer aggregation |
| **Trending/ranking** | Dedicated trending-service with recency window |
| **Observability** | Per-service metrics, p95 latency, cache hit rate, compression ratio |
| **Explicit trade-offs** | Eventual consistency, coarse invalidation, documented in README |

---

## Service Dependency Matrix

| Service | Depends on | Stateless? |
|---------|--------------|------------|
| api-gateway | suggestion, search, trending | Yes |
| suggestion-service | Redis cache, PostgreSQL, trending (optional) | Yes |
| search-service | Redis Streams | Yes |
| trending-service | PostgreSQL | Yes |
| batch-writer | Redis Streams, PostgreSQL, Redis cache | No (in-memory buffer) |
| web | api-gateway | Yes |

---

## Data Model

```mermaid
erDiagram
    queries {
        serial id PK
        text query UK
        bigint count
        timestamptz updated_at
    }
    search_events {
        bigserial id PK
        text query
        timestamptz searched_at
    }
    queries ||--o{ search_events : "tracks recency for"
```

**Cache key schema:** `suggest:{prefix}` → JSON array of `{ query, count }`

**Stream schema:** `search:events` → fields `{ query, timestamp }`

---

## Deployment Topology (Local)

```mermaid
flowchart TB
    subgraph DockerCompose
        PG[(postgres:5432)]
        RS[(redis-streams:6379)]
        RC1[(redis-cache-1:6380)]
        RC2[(redis-cache-2:6381)]
        RC3[(redis-cache-2:6382)]
    end

    subgraph NodeProcesses
        GW[api-gateway:3000]
        SS[suggestion:3001]
        SR[search:3002]
        TR[trending:3003]
        BW[batch-writer:3004]
        WEB[web:5173]
    end

    GW --> SS & SR & TR
    SS --> RC1 & RC2 & RC3 & PG
    SR --> RS
    BW --> RS & PG & RC1 & RC2 & RC3
    TR --> PG
    WEB --> GW
```

This local topology mirrors a production layout where each box would be a separate deployment unit (ECS task, K8s Deployment, etc.).
