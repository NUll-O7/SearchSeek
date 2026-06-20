const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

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

export async function fetchSuggestions(
  prefix: string,
  mode: "base" | "trending" = "base"
): Promise<SuggestResponse> {
  const params = new URLSearchParams({ q: prefix, mode });
  const res = await fetch(`${API_URL}/suggest?${params}`);
  if (!res.ok) throw new Error(`Suggest failed: ${res.status}`);
  return res.json();
}

export async function submitSearch(query: string): Promise<SearchResponse> {
  const res = await fetch(`${API_URL}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  return res.json();
}

export async function fetchTrending(): Promise<TrendingItem[]> {
  const res = await fetch(`${API_URL}/trending`);
  if (!res.ok) throw new Error(`Trending failed: ${res.status}`);
  const data = await res.json();
  return data.trending;
}

export async function fetchCacheDebug(prefix: string) {
  const res = await fetch(`${API_URL}/cache/debug?prefix=${encodeURIComponent(prefix)}`);
  if (!res.ok) throw new Error(`Cache debug failed: ${res.status}`);
  return res.json();
}
