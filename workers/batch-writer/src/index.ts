import {
  config,
  closeDbPool,
  closeRedisConnections,
  getStreamRedis,
} from "@typeahead/shared";
import { metrics } from "@typeahead/metrics";
import {
  ensureConsumerGroup,
  consumeEvents,
  flushBatch,
  getBatchStats,
} from "./aggregator.js";

/**
 * Batch Writer Worker
 *
 * Lifecycle:
 * 1. Consume search events from Redis Stream
 * 2. Aggregate duplicate queries in memory
 * 3. Flush on interval OR threshold
 * 4. Invalidate cache so next /suggest reads fresh counts
 *
 * This worker scales independently from read-path services.
 */

async function main(): Promise<void> {
  console.log("[batch-writer] Starting...");
  console.log(
    `[batch-writer] Flush interval: ${config.batchFlushIntervalMs}ms, ` +
      `threshold: ${config.batchFlushThreshold} events`
  );

  await getStreamRedis().connect();
  await ensureConsumerGroup();

  // Periodic flush timer — ensures low-traffic periods still persist.
  const flushTimer = setInterval(async () => {
    try {
      await flushBatch();
    } catch {
      // Error logged in flushBatch; retry next interval.
    }
  }, config.batchFlushIntervalMs);

  // Consume loop
  const consumeLoop = async (): Promise<void> => {
    while (true) {
      try {
        await consumeEvents();
      } catch (err) {
        console.error("[batch-writer] Consume error:", err);
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  };

  // Expose minimal health endpoint via a tiny inline HTTP server for metrics
  const { createServer } = await import("node:http");
  const server = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", service: "batch-writer", ...getBatchStats() }));
    } else if (req.url === "/metrics") {
      const stats = getBatchStats();
      metrics.setGauge("batch_pending_queries", stats.pendingQueries);
      metrics.setGauge("batch_compression_ratio", stats.compressionRatio);
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end(metrics.toPrometheusText());
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  server.listen(3004, () => console.log("[batch-writer] metrics on :3004"));

  consumeLoop();

  process.on("SIGINT", async () => {
    clearInterval(flushTimer);
    await flushBatch();
    await closeDbPool();
    await closeRedisConnections();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("[batch-writer] Fatal:", err);
  process.exit(1);
});
