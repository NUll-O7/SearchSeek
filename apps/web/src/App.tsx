import { useState, useEffect } from "react";
import { useTypeahead } from "./hooks/useTypeahead";
import { submitSearch, fetchTrending, type TrendingItem } from "./api";
import { SearchBox } from "./components/SearchBox";
import { SuggestionDropdown } from "./components/SuggestionDropdown";
import { TrendingSection } from "./components/TrendingSection";
import { SearchResult } from "./components/SearchResult";

export default function App() {
  const [mode, setMode] = useState<"base" | "trending">("base");
  const [searchResult, setSearchResult] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [trending, setTrending] = useState<TrendingItem[]>([]);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [trendingLoading, setTrendingLoading] = useState(true);

  const {
    query,
    setQuery,
    suggestions,
    loading,
    error,
    source,
    latencyMs,
    activeIndex,
    setActiveIndex,
    handleKeyDown,
  } = useTypeahead({ mode });

  const loadTrending = async () => {
    setTrendingLoading(true);
    setTrendingError(null);
    try {
      const data = await fetchTrending();
      setTrending(data);
    } catch (err) {
      setTrendingError(err instanceof Error ? err.message : "Failed to load trending");
    } finally {
      setTrendingLoading(false);
    }
  };

  useEffect(() => {
    loadTrending();
    const interval = setInterval(loadTrending, 30000);
    return () => clearInterval(interval);
  }, []);

  const handleSearch = async (searchQuery: string) => {
    const q = searchQuery.trim();
    if (!q) return;

    setSearchLoading(true);
    setSearchError(null);
    setSearchResult(null);

    try {
      const res = await submitSearch(q);
      setSearchResult(res.message);
      setQuery(q);
      // Refresh trending after a short delay to allow batch writer to flush
      setTimeout(loadTrending, 6000);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelect = (selected: string) => {
    setQuery(selected);
    handleSearch(selected);
  };

  return (
    <div className="min-h-screen bg-surface text-text-primary">
      <div className="mx-auto max-w-2xl px-5 py-16">
        {/* ── Header ── */}
        <header className="mb-12 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-text-primary">
            Search Typeahead
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            Distributed typeahead · consistent hashing · batch writes · trending
          </p>
        </header>

        {/* ── Search area ── */}
        <div className="relative mb-5">
          <SearchBox
            query={query}
            onChange={setQuery}
            onSearch={() => handleSearch(query)}
            onKeyDown={(e) => handleKeyDown(e, handleSelect)}
            loading={loading}
          />

          <SuggestionDropdown
            suggestions={suggestions}
            activeIndex={activeIndex}
            onSelect={handleSelect}
            onHover={setActiveIndex}
            visible={query.length > 0 && (suggestions.length > 0 || loading || !!error)}
          />

          {/* Suggestion error */}
          {error && (
            <p className="mt-2 text-sm text-red-400" role="alert">
              {error}
            </p>
          )}

          {/* Source / latency indicator */}
          {source && latencyMs !== null && !error && (
            <p className="mt-2 text-xs text-text-muted">
              {source === "cache" ? "⚡" : "🗄️"} {source} · {latencyMs}ms
            </p>
          )}
        </div>

        {/* ── Ranking mode switcher ── */}
        <div className="mb-6 flex items-center gap-3">
          <span className="text-xs font-medium uppercase tracking-wider text-text-muted">Mode</span>
          <div className="flex rounded-lg bg-surface-raised p-1 border border-border-subtle" id="mode-switcher">
            <button
              onClick={() => setMode("base")}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-all duration-150 ${
                mode === "base"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-muted hover:text-text-secondary"
              }`}
              id="mode-base"
            >
              Base
            </button>
            <button
              onClick={() => setMode("trending")}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-all duration-150 ${
                mode === "trending"
                  ? "bg-accent text-white shadow-sm"
                  : "text-text-muted hover:text-text-secondary"
              }`}
              id="mode-trending"
            >
              Trending
            </button>
          </div>
        </div>

        {/* ── Search result ── */}
        <SearchResult
          result={searchResult}
          error={searchError}
          loading={searchLoading}
        />

        {/* ── Trending section ── */}
        <TrendingSection
          items={trending}
          loading={trendingLoading}
          error={trendingError}
          onSelect={handleSelect}
        />

        {/* ── Footer ── */}
        <footer className="mt-12 text-center text-xs text-text-muted">
          Fastify · PostgreSQL · Redis Streams · Consistent Hashing
        </footer>
      </div>
    </div>
  );
}
