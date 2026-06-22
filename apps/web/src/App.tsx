import { useState, useEffect } from "react";
import { useTypeahead } from "./hooks/useTypeahead";
import { submitSearch, fetchTrending, type TrendingItem } from "./api";
import { SearchBox } from "./components/SearchBox";
import { SuggestionDropdown } from "./components/SuggestionDropdown";
import { TrendingSection } from "./components/TrendingSection";
import { SearchResult } from "./components/SearchResult";
import { StatusBadge } from "./components/ui";

/* ──────────────────────────────────────────────────────────────────
 * Architecture insight chips
 * Small strip below the trending section that surfaces the technical
 * stack for the HLD demo audience — communicates design seriousness.
 * ────────────────────────────────────────────────────────────────── */
const ARCH_CHIPS: { label: string; detail: string }[] = [
  { label: "Fastify",          detail: "API Gateway"           },
  { label: "PostgreSQL",       detail: "Persistent store"      },
  { label: "Redis Streams",    detail: "Async batch writes"    },
  { label: "Consistent Hash",  detail: "Cache node routing"    },
  { label: "Trie + Score",     detail: "Typeahead ranking"     },
];

export default function App() {
  const [mode, setMode]                   = useState<"base" | "trending">("base");
  const [searchResult, setSearchResult]   = useState<string | null>(null);
  const [searchError, setSearchError]     = useState<string | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [trending, setTrending]           = useState<TrendingItem[]>([]);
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

  /* ── Trending data fetching ── */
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
    // Auto-refresh trending every 30 s so the board stays live during demo
    const interval = setInterval(loadTrending, 30_000);
    return () => clearInterval(interval);
  }, []);

  /* ── Search submission ── */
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
      // Batch writer flushes ~every 5 s; wait 6 s then refresh trending
      setTimeout(loadTrending, 6_000);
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
    /*
     * Page background: warm paper with a very subtle dot-texture strip
     * in the hero area achieved via the halftone-corner utility.
     */
    <div className="min-h-screen bg-paper text-ink">

      {/* ══════════════════════════════════════════════════════════════
       *  HERO STRIP
       *  Full-width header with halftone texture corners, dark ink
       *  border on the bottom to separate from content area.
       * ══════════════════════════════════════════════════════════════ */}
      <header className="relative overflow-hidden border-b-2 border-ink/10 bg-paper-raised px-5 py-12">

        {/* Halftone texture — top-left and top-right corners only */}
        <div
          className="halftone-corner pointer-events-none absolute -left-4 -top-4 h-40 w-40"
          aria-hidden
          style={{
            maskImage: "radial-gradient(ellipse at top left, black 20%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(ellipse at top left, black 20%, transparent 70%)",
          }}
        />
        <div
          className="halftone-corner pointer-events-none absolute -right-4 -top-4 h-40 w-40"
          aria-hidden
          style={{
            maskImage: "radial-gradient(ellipse at top right, black 20%, transparent 70%)",
            WebkitMaskImage: "radial-gradient(ellipse at top right, black 20%, transparent 70%)",
          }}
        />

        <div className="relative mx-auto max-w-2xl">
          {/* Project name */}
          <div className="mb-6 text-center">
            <h1
              className="text-6xl tracking-tight text-ink"
              style={{ fontFamily: "'Bebas Neue', sans-serif", letterSpacing: "0.05em" }}
            >
              SearchSeek
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              Distributed typeahead · consistent hashing · batch writes · trending signal
            </p>
          </div>

          {/* ── Search area (relative container for the dropdown) ── */}
          <div className="relative">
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
              query={query}
            />
          </div>

          {/* ── Meta row: source badge + latency + mode switcher ── */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">

            {/* Source / latency indicator */}
            <div className="flex items-center gap-2 text-xs" aria-live="polite" aria-atomic>
              {source && latencyMs !== null && !error ? (
                <>
                  <StatusBadge variant={source === "cache" ? "cache" : "db"} />
                  <span
                    className="text-ink-faint"
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  >
                    {latencyMs} ms
                  </span>
                </>
              ) : (
                <span className="text-ink-faint">—</span>
              )}
              {error && (
                <span className="text-red-600 text-xs">{error}</span>
              )}
            </div>

            {/* Ranking mode switcher */}
            <div className="flex items-center gap-2" id="mode-switcher">
              <span
                className="text-[11px] font-semibold uppercase tracking-widest text-ink-faint"
                style={{ fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Mode
              </span>
              <div className="flex rounded-lg border-2 border-ink/20 bg-paper p-0.5">
                {(["base", "trending"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`
                      rounded-md px-3.5 py-1.5 text-[12px] font-semibold uppercase tracking-wide
                      transition-all duration-150
                      ${mode === m
                        ? "bg-ink text-paper comic-shadow-sm"
                        : "text-ink-muted hover:text-ink"
                      }
                    `}
                    style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                    id={`mode-${m}`}
                    aria-pressed={mode === m}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════
       *  CONTENT AREA
       * ══════════════════════════════════════════════════════════════ */}
      <main className="mx-auto max-w-2xl px-5 py-8">

        {/* ── Search result card ── */}
        {(searchLoading || searchError || searchResult) && (
          <div className="mb-6">
            <SearchResult
              result={searchResult}
              error={searchError}
              loading={searchLoading}
            />
          </div>
        )}

        {/* ── Trending board ── */}
        <TrendingSection
          items={trending}
          loading={trendingLoading}
          error={trendingError}
          onSelect={handleSelect}
        />

        {/* ── Architecture insight strip ──────────────────────────────
         *  Small chip row that surfaces the technical stack.
         *  Gives the HLD demo a "system-design dashboard" flavour.
         * ──────────────────────────────────────────────────────────── */}
        <section className="mt-8" aria-label="Architecture components">
          <p
            className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-ink-faint"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Architecture
          </p>
          <div className="flex flex-wrap gap-2">
            {ARCH_CHIPS.map(({ label, detail }) => (
              <div
                key={label}
                className="flex items-center gap-1.5 rounded-lg border border-ink/15 bg-paper-raised px-3 py-1.5"
                title={detail}
              >
                <span
                  className="text-[12px] font-semibold text-ink"
                  style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                >
                  {label}
                </span>
                <span className="text-[11px] text-ink-faint">· {detail}</span>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* ── Footer ── */}
      <footer className="mx-auto max-w-2xl px-5 pb-10 pt-2 text-center">
        <p
          className="text-[11px] text-ink-faint"
          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
        >
          HLD Assignment · Distributed Systems · SearchSeek
        </p>
      </footer>
    </div>
  );
}
