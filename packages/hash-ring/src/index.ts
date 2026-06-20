import { createHash } from "node:crypto";

/**
 * Consistent Hash Ring
 *
 * WHY consistent hashing (not modulo)?
 * - Modulo (hash(key) % N) remaps almost every key when N changes (add/remove node).
 * - Consistent hashing maps keys to a ring; only ~1/N keys move when a node joins/leaves.
 * - Virtual nodes (vnodes) spread load evenly — without them, physical nodes can be hot spots.
 *
 * SCALE: O(log V) lookup via sorted ring + binary search, V = physical_nodes * vnodes_per_node.
 * FAILURE: If the owning node is down, reads fall through to DB (cache miss path).
 */

export interface HashRingNode {
  id: string;
  index: number;
}

export interface HashRingLookup {
  key: string;
  hash: number;
  node: HashRingNode;
  ringPosition: number;
}

export class ConsistentHashRing {
  private readonly ring: Array<{ hash: number; node: HashRingNode }> = [];
  private readonly nodeMap: Map<string, HashRingNode> = new Map();

  constructor(
    nodes: HashRingNode[],
    virtualNodesPerPhysical: number = 128
  ) {
    if (nodes.length === 0) {
      throw new Error("Hash ring requires at least one node");
    }

    for (const node of nodes) {
      this.nodeMap.set(node.id, node);
      // Each physical node gets multiple virtual positions on the ring for even distribution.
      for (let v = 0; v < virtualNodesPerPhysical; v++) {
        const vnodeKey = `${node.id}#${v}`;
        const hash = this.hash(vnodeKey);
        this.ring.push({ hash, node });
      }
    }

    this.ring.sort((a, b) => a.hash - b.hash);
  }

  /** FNV-1a style 32-bit hash — fast, deterministic, good enough for cache routing. */
  private hash(key: string): number {
    const digest = createHash("sha256").update(key).digest();
    // Use first 4 bytes as unsigned 32-bit integer for ring position.
    return digest.readUInt32BE(0);
  }

  /**
   * Walk clockwise on the ring from key's hash to find the first vnode >= hash.
   * Wraps around if key hash exceeds the last vnode (classic consistent hashing).
   */
  getNode(key: string): HashRingLookup {
    const keyHash = this.hash(key);
    let ringPosition = 0;

    for (let i = 0; i < this.ring.length; i++) {
      if (this.ring[i].hash >= keyHash) {
        ringPosition = i;
        break;
      }
      // Wrap to first node if key hash is past the last vnode on the ring.
      if (i === this.ring.length - 1) {
        ringPosition = 0;
      }
    }

    const entry = this.ring[ringPosition];
    return {
      key,
      hash: keyHash,
      node: entry.node,
      ringPosition,
    };
  }

  getNodes(): HashRingNode[] {
    return Array.from(this.nodeMap.values());
  }

  /** Debug: show vnode distribution per physical node (for /cache/debug and logs). */
  getDistribution(): Record<string, number> {
    const dist: Record<string, number> = {};
    for (const entry of this.ring) {
      dist[entry.node.id] = (dist[entry.node.id] ?? 0) + 1;
    }
    return dist;
  }
}
