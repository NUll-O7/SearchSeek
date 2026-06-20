export interface Suggestion {
  query: string;
  count: number;
  score?: number;
}

export interface SuggestResponse {
  suggestions: Suggestion[];
  source: "cache" | "database";
  latencyMs: number;
  mode: "base" | "trending";
}

export interface SearchRequest {
  query: string;
}

export interface SearchResponse {
  message: string;
  query: string;
}

export interface TrendingItem {
  query: string;
  score: number;
  historicalCount: number;
  recentCount: number;
}

export interface TrendingResponse {
  trending: TrendingItem[];
}

export interface CacheDebugResponse {
  prefix: string;
  cacheKey: string;
  owningNode: {
    id: string;
    index: number;
    redisUrl: string;
  };
  hashLookup: {
    keyHash: number;
    ringPosition: number;
  };
  cacheStatus: "hit" | "miss";
  cachedValue: Suggestion[] | null;
  ringDistribution: Record<string, number>;
  allNodes: Array<{ id: string; index: number; redisUrl: string }>;
}

export interface SearchEvent {
  query: string;
  timestamp: number;
}

export const MAX_SUGGESTIONS = 10;
export const MIN_PREFIX_LENGTH = 1;
