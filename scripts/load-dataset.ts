/**
 * Dataset loader — seeds PostgreSQL with sample queries and popularity counts.
 *
 * Usage: npm run load-dataset
 *
 * Strategy: loads a curated list of tech/search terms with weighted counts
 * to simulate realistic prefix distribution and hot-query skew.
 */

import pg from "pg";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://typeahead:typeahead@localhost:5432/typeahead";

interface SeedEntry {
  query: string;
  count: number;
}

async function loadFromJson(filePath: string): Promise<SeedEntry[]> {
  const raw = readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as SeedEntry[];
}

function getDefaultSeed(): SeedEntry[] {
  return [
    { query: "javascript", count: 15420 },
    { query: "java", count: 12300 },
    { query: "json api", count: 8900 },
    { query: "jupyter notebook", count: 5600 },
    { query: "react", count: 22100 },
    { query: "react native", count: 9800 },
    { query: "redis", count: 11200 },
    { query: "ruby on rails", count: 4300 },
    { query: "rust programming", count: 7800 },
    { query: "python", count: 28500 },
    { query: "python tutorial", count: 14200 },
    { query: "postgresql", count: 9100 },
    { query: "typescript", count: 18700 },
    { query: "tailwind css", count: 6500 },
    { query: "docker", count: 16800 },
    { query: "docker compose", count: 7200 },
    { query: "kubernetes", count: 13400 },
    { query: "machine learning", count: 19800 },
    { query: "mongodb", count: 8700 },
    { query: "node.js", count: 17600 },
    { query: "next.js", count: 12300 },
    { query: "graphql", count: 5900 },
    { query: "aws lambda", count: 8100 },
    { query: "system design", count: 11500 },
    { query: "search engine", count: 4200 },
    { query: "consistent hashing", count: 2100 },
    { query: "typeahead", count: 1800 },
    { query: "autocomplete", count: 3400 },
    { query: "elasticsearch", count: 7600 },
    { query: "apache kafka", count: 6800 },
    { query: "rabbitmq", count: 3900 },
    { query: "microservices", count: 9200 },
    { query: "api gateway", count: 5100 },
    { query: "load balancer", count: 4800 },
    { query: "caching strategies", count: 2900 },
    { query: "database indexing", count: 3700 },
    { query: "sql joins", count: 6100 },
    { query: "nosql", count: 5400 },
    { query: "git", count: 14200 },
    { query: "github actions", count: 5800 },
    { query: "vim", count: 3200 },
    { query: "vscode", count: 8900 },
    { query: "algorithm", count: 10800 },
    { query: "data structures", count: 9600 },
    { query: "binary search", count: 4500 },
    { query: "dynamic programming", count: 7200 },
    { query: "leetcode", count: 11400 },
    { query: "interview prep", count: 6800 },
    { query: "resume tips", count: 3900 },
    { query: "salary negotiation", count: 2800 },
  ];
}

async function seedDatabase(entries: SeedEntry[]): Promise<void> {
  const pool = new pg.Pool({ connectionString: DATABASE_URL });

  console.log(`[load-dataset] Connecting to ${DATABASE_URL}`);
  console.log(`[load-dataset] Seeding ${entries.length} queries...`);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Clear existing data for idempotent re-runs
    await client.query("TRUNCATE search_events RESTART IDENTITY");
    await client.query("TRUNCATE queries RESTART IDENTITY");

    for (const { query, count } of entries) {
      await client.query(
        `INSERT INTO queries (query, count) VALUES ($1, $2)
         ON CONFLICT (query) DO UPDATE SET count = $2`,
        [query, count]
      );
    }

    // Seed search_events so trending has recent activity even on fresh setup.
    // Spreads events across the last hour to simulate realistic recent searches.
    const topQueries = entries
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    for (const { query, count } of topQueries) {
      // Scale recent events proportionally to historical count (capped for demo)
      const recentEvents = Math.min(Math.ceil(count / 1000), 20);
      await client.query(
        `INSERT INTO search_events (query, searched_at)
         SELECT $1, NOW() - (random() * INTERVAL '3600 seconds')
         FROM generate_series(1, $2)`,
        [query, recentEvents]
      );
    }
    console.log(`[load-dataset] Seeded ${topQueries.length} queries with recent search_events for trending.`);

    await client.query("COMMIT");
    console.log(`[load-dataset] Successfully seeded ${entries.length} queries.`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main(): Promise<void> {
  const customPath = resolve(__dirname, "data/queries.json");
  let entries: SeedEntry[];

  if (existsSync(customPath)) {
    console.log(`[load-dataset] Loading from ${customPath}`);
    entries = await loadFromJson(customPath);
  } else {
    console.log("[load-dataset] Using built-in default seed dataset");
    entries = getDefaultSeed();
  }

  await seedDatabase(entries);
}

main().catch((err) => {
  console.error("[load-dataset] Failed:", err);
  process.exit(1);
});
