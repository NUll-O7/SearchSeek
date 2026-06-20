import { Redis } from "ioredis";
import { config } from "./config.js";

let streamClient: Redis | null = null;
const cacheClients: Redis[] = [];

/** Event stream Redis — write path only; decouples search submission from persistence. */
export function getStreamRedis(): Redis {
  if (!streamClient) {
    streamClient = new Redis(config.redisStreamUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    });
  }
  return streamClient;
}

/**
 * One Redis client per logical cache node.
 * Consistent hashing picks which client owns a given prefix key.
 */
export function getCacheRedisClients(): Redis[] {
  if (cacheClients.length === 0) {
    for (const url of config.redisCacheNodeUrls) {
      cacheClients.push(
        new Redis(url, {
          maxRetriesPerRequest: 3,
          lazyConnect: true,
        })
      );
    }
  }
  return cacheClients;
}

export async function closeRedisConnections(): Promise<void> {
  if (streamClient) {
    await streamClient.quit();
    streamClient = null;
  }
  await Promise.all(cacheClients.map((c) => c.quit()));
  cacheClients.length = 0;
}
