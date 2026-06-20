import { ConsistentHashRing, type HashRingLookup } from "@typeahead/hash-ring";
import type { Redis } from "ioredis";
import { getCacheRedisClients } from "./redis.js";
import { config } from "./config.js";

/**
 * CacheRouter ties consistent hashing to physical Redis clients.
 *
 * Cache key format: `suggest:{normalizedPrefix}` — entire prefix string is hashed
 * so hot prefixes (e.g. "a", "the") distribute across nodes instead of colliding.
 *
 * TRADE-OFF: We cache full suggestion lists per prefix, not a trie.
 * - Pro: O(1) Redis GET on hit, simple invalidation on batch flush.
 * - Con: Many distinct prefixes = more cache entries; mitigated by TTL.
 */

export interface RoutedCacheClient {
  nodeId: string;
  nodeIndex: number;
  redisUrl: string;
  client: Redis;
  cacheKey: string;
  lookup: HashRingLookup;
}

let hashRing: ConsistentHashRing | null = null;

function buildHashRing(): ConsistentHashRing {
  const nodes = config.redisCacheNodeUrls.map((_url, index) => ({
    id: `cache-node-${index}`,
    index,
  }));
  return new ConsistentHashRing(nodes, config.hashRingVirtualNodes);
}

export function getHashRing(): ConsistentHashRing {
  if (!hashRing) {
    hashRing = buildHashRing();
  }
  return hashRing;
}

export function buildCacheKey(prefix: string): string {
  return `suggest:${prefix.toLowerCase().trim()}`;
}

/** Route a prefix to the owning Redis node via consistent hashing. */
export function routeCache(prefix: string): RoutedCacheClient {
  const ring = getHashRing();
  const cacheKey = buildCacheKey(prefix);
  const lookup = ring.getNode(cacheKey);
  const clients = getCacheRedisClients();
  const nodeIndex = lookup.node.index;

  return {
    nodeId: lookup.node.id,
    nodeIndex,
    redisUrl: config.redisCacheNodeUrls[nodeIndex],
    client: clients[nodeIndex],
    cacheKey,
    lookup,
  };
}
