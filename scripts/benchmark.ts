/**
 * Benchmark + Stress Test — SearchSeek
 *
 * Usage: npm run benchmark
 *
 * Tests the system under realistic load to validate submission-readiness.
 * Requires all services to be running (npm run dev in another terminal).
 *
 * Phases:
 *  1. Preflight — checks all services are healthy
 *  2. Warmup    — 50 suggest requests to populate cache
 *  3. Suggest load test  — 100 concurrent connections, 15s (cache-hit dominated)
 *  4. Search write test  — 20 concurrent, 10s (write path / Redis Stream)
 *  5. Mixed realistic    — 80% suggest / 20% search, 30 concurrent, 20s
 *
 * Output: console summary + scripts/benchmark-results.json
 */

import autocannon from "autocannon";
import { writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const GATEWAY = process.env.GATEWAY_URL ?? "http://localhost:3000";

// Mixed hot prefixes that should hit cache after warmup
const SUGGEST_PREFIXES = [
  "how", "how to", "how to w", "how to write",
  "what", "what is", "what are",
  "sy", "sys", "syst", "system",
  "re", "rea", "reac",
  "py", "pyt", "pyth",
  "dif", "diff", "diffe",
  "best", "best p",
  "ty", "typ", "type",
  "con", "cons", "consis",
];

const SEARCH_BODIES = [
  '{"query":"how to write clean code"}',
  '{"query":"what is consistent hashing"}',
  '{"query":"system design typeahead"}',
  '{"query":"best practices for caching"}',
  '{"query":"difference between redis and memcached"}',
];

// ── Utilities ──────────────────────────────────────────────────────────────

function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function banner(msg: string) {
  console.log(`\n${"═".repeat(60)}`);
  console.log(`  ${msg}`);
  console.log("═".repeat(60));
}

function printResult(label: string, result: autocannon.Result) {
  const { requests, latency, throughput, errors, non2xx } = result;
  // autocannon uses p97_5 for the ~p95 slot and p99 for p99
  const p50  = latency.p50  ?? latency["p50"]  ?? "—";
  const p95  = (latency as Record<string, number>)["p97_5"] ?? latency.p99 ?? "—";
  const p99  = latency.p99  ?? "—";
  console.log(`\n📊 ${label}`);
  console.log(`   Requests/sec : ${requests.average.toFixed(1)} avg  (${requests.min}–${requests.max})`);
  console.log(`   Latency p50  : ${p50} ms`);
  console.log(`   Latency p95  : ${p95} ms`);
  console.log(`   Latency p99  : ${p99} ms`);
  console.log(`   Throughput   : ${(throughput.average / 1024).toFixed(1)} KB/s`);
  console.log(`   Errors       : ${errors}  |  Non-2xx: ${non2xx}`);
}

// ── Phase 0: Preflight ─────────────────────────────────────────────────────

async function preflight(): Promise<void> {
  banner("Phase 0 — Preflight health check");
  const res = await fetch(`${GATEWAY}/health`).catch(() => null);
  if (!res || !res.ok) {
    console.error(`\n❌ Gateway not reachable at ${GATEWAY}`);
    console.error("   Make sure all services are running: npm run dev\n");
    process.exit(1);
  }
  const health = await res.json() as { status: string; services?: Record<string, { status: string }> };
  console.log(`\n✅ Gateway status: ${health.status}`);
  if (health.services) {
    for (const [svc, s] of Object.entries(health.services)) {
      const icon = s.status === "ok" ? "✅" : "⚠️ ";
      console.log(`   ${icon}  ${svc}: ${s.status}`);
    }
  }
  if (health.status === "degraded") {
    console.warn("\n⚠️  Some services are degraded — results may not reflect full system performance.");
  }
}

// ── Phase 1: Warmup ────────────────────────────────────────────────────────

async function warmup(): Promise<void> {
  banner("Phase 1 — Cache warmup (50 requests)");
  for (const prefix of SUGGEST_PREFIXES) {
    await fetch(`${GATEWAY}/suggest?q=${encodeURIComponent(prefix)}`).catch(() => null);
  }
  // Extra passes on hottest prefixes
  for (const prefix of ["how", "what", "sy", "re"]) {
    await fetch(`${GATEWAY}/suggest?q=${encodeURIComponent(prefix)}`).catch(() => null);
  }
  console.log("✅ Warmup complete — cache should be populated for common prefixes");
}

// ── Run autocannon ─────────────────────────────────────────────────────────

function runAutocannon(opts: autocannon.Options): Promise<autocannon.Result> {
  return new Promise((resolve, reject) => {
    const instance = autocannon(opts, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });
    autocannon.track(instance, { renderProgressBar: true });
  });
}

// ── Phase 2: Suggest load test ─────────────────────────────────────────────

async function suggestLoadTest(): Promise<autocannon.Result> {
  banner("Phase 2 — Suggest load test (100 concurrent, 15s)");
  console.log("   Hot prefixes — expected high cache hit rate\n");

  return runAutocannon({
    url: GATEWAY,
    connections: 100,
    duration: 15,
    requests: SUGGEST_PREFIXES.map((prefix) => ({
      method: "GET",
      path: `/suggest?q=${encodeURIComponent(prefix)}`,
    })),
    title: "Suggest Load",
  });
}

// ── Phase 3: Search write test ─────────────────────────────────────────────

async function searchWriteTest(): Promise<autocannon.Result> {
  banner("Phase 3 — Search write test (20 concurrent, 10s)");
  console.log("   POST /search — exercises Redis Stream publish path\n");

  return runAutocannon({
    url: GATEWAY,
    connections: 20,
    duration: 10,
    requests: SEARCH_BODIES.map((body) => ({
      method: "POST",
      path: "/search",
      headers: { "content-type": "application/json" },
      body,
    })),
    title: "Search Write",
  });
}

// ── Phase 4: Mixed realistic ───────────────────────────────────────────────

async function mixedTest(): Promise<autocannon.Result> {
  banner("Phase 4 — Mixed realistic (30 concurrent, 20s, 80% read / 20% write)");
  console.log("   Closest to real traffic — expect cache hit dominance\n");

  // Build a weighted request array: 4 suggest per 1 search
  const mixed = [
    ...SUGGEST_PREFIXES.slice(0, 20).map((prefix) => ({
      method: "GET" as const,
      path: `/suggest?q=${encodeURIComponent(prefix)}`,
    })),
    ...SEARCH_BODIES.map((body) => ({
      method: "POST" as const,
      path: "/search",
      headers: { "content-type": "application/json" },
      body,
    })),
  ];

  return runAutocannon({
    url: GATEWAY,
    connections: 30,
    duration: 20,
    requests: mixed,
    title: "Mixed 80/20",
  });
}

// ── Phase 5: Rate limit verification ──────────────────────────────────────

async function rateLimitVerification(): Promise<void> {
  banner("Phase 5 — Rate limit verification");
  console.log("   Firing 110 rapid requests to /suggest — expect 429 from req 101+\n");

  let ok = 0;
  let limited = 0;
  let other = 0;
  const results = await Promise.allSettled(
    Array.from({ length: 110 }, () =>
      fetch(`${GATEWAY}/suggest?q=how`).then((r) => r.status)
    )
  );

  for (const r of results) {
    if (r.status === "fulfilled") {
      if (r.value === 200) ok++;
      else if (r.value === 429) limited++;
      else other++;
    }
  }

  console.log(`   200 OK: ${ok}  |  429 Too Many Requests: ${limited}  |  Other: ${other}`);
  if (limited > 0) {
    console.log("   ✅ Rate limiting is active");
  } else {
    console.log("   ⚠️  No 429s observed — rate limiter may not have triggered yet (window may have reset)");
  }
}

// ── Fetch metrics snapshot ─────────────────────────────────────────────────

async function fetchMetrics(): Promise<string> {
  try {
    const res = await fetch(`${GATEWAY}/metrics`);
    return res.ok ? await res.text() : "(metrics unavailable)";
  } catch {
    return "(metrics endpoint unreachable)";
  }
}

// ── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("\n🚀 SearchSeek — Benchmark & Stress Test");
  console.log(`   Target: ${GATEWAY}`);
  console.log(`   Time  : ${new Date().toISOString()}`);

  await preflight();
  await warmup();

  const suggestResult = await suggestLoadTest();
  printResult("Suggest Load Test", suggestResult);

  const searchResult = await searchWriteTest();
  printResult("Search Write Test", searchResult);

  const mixedResult = await mixedTest();
  printResult("Mixed 80/20 Test", mixedResult);

  await rateLimitVerification();

  const metricsSnapshot = await fetchMetrics();

  // Write results JSON
  const output = {
    runAt: new Date().toISOString(),
    gateway: GATEWAY,
    phases: {
      suggestLoad: {
        requestsPerSecAvg: suggestResult.requests.average,
        latencyP50: suggestResult.latency.p50,
        latencyP95: (suggestResult.latency as Record<string, number>)["p97_5"] ?? suggestResult.latency.p99,
        latencyP99: suggestResult.latency.p99,
        errors: suggestResult.errors,
        non2xx: suggestResult.non2xx,
        throughputKBps: +(suggestResult.throughput.average / 1024).toFixed(1),
      },
      searchWrite: {
        requestsPerSecAvg: searchResult.requests.average,
        latencyP50: searchResult.latency.p50,
        latencyP95: (searchResult.latency as Record<string, number>)["p97_5"] ?? searchResult.latency.p99,
        latencyP99: searchResult.latency.p99,
        errors: searchResult.errors,
        non2xx: searchResult.non2xx,
        throughputKBps: +(searchResult.throughput.average / 1024).toFixed(1),
      },
      mixed8020: {
        requestsPerSecAvg: mixedResult.requests.average,
        latencyP50: mixedResult.latency.p50,
        latencyP95: (mixedResult.latency as Record<string, number>)["p97_5"] ?? mixedResult.latency.p99,
        latencyP99: mixedResult.latency.p99,
        errors: mixedResult.errors,
        non2xx: mixedResult.non2xx,
        throughputKBps: +(mixedResult.throughput.average / 1024).toFixed(1),
      },
    },
    metricsSnapshot,
  };

  const outPath = resolve(__dirname, "benchmark-results.json");
  writeFileSync(outPath, JSON.stringify(output, null, 2));

  banner("Benchmark Complete");
  console.log(`\n✅ Results saved to: ${outPath}`);
  console.log("\n📈 Summary:");
  const getP95 = (r: autocannon.Result) =>
    (r.latency as Record<string, number>)["p97_5"] ?? r.latency.p99 ?? "—";
  console.log(`   Suggest  p95: ${getP95(suggestResult)} ms  (target < 50ms cache-hit)`);
  console.log(`   Search   p95: ${getP95(searchResult)} ms  (target < 10ms publish)`);
  console.log(`   Mixed    p95: ${getP95(mixedResult)} ms`);
  console.log(`   Suggest  RPS: ${suggestResult.requests.average.toFixed(0)}`);
  console.log(`   Search   RPS: ${searchResult.requests.average.toFixed(0)}\n`);
}

main().catch((err) => {
  console.error("\n❌ Benchmark failed:", err);
  process.exit(1);
});
