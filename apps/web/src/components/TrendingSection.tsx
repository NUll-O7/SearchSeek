import type { TrendingItem } from "../api";

interface TrendingSectionProps {
  items: TrendingItem[];
  loading: boolean;
  error: string | null;
  onSelect: (query: string) => void;
}

export function TrendingSection({ items, loading, error, onSelect }: TrendingSectionProps) {
  // Find max score for relative bar chart widths
  const maxScore = items.length > 0 ? Math.max(...items.map((i) => i.score)) : 1;

  return (
    <section className="mt-10 rounded-xl border border-border-subtle bg-surface-raised p-6" id="trending-section">
      <div className="mb-5 flex items-center gap-2">
        <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.047 8.287 8.287 0 009 9.601a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 18a3.75 3.75 0 00.495-7.468 5.99 5.99 0 00-1.925 3.547 5.975 5.975 0 01-2.133-1.001A3.75 3.75 0 0012 18z" />
        </svg>
        <h2 className="text-base font-semibold text-text-primary">Trending Searches</h2>
      </div>

      {/* Loading state */}
      {loading && (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-6 w-6 rounded-md bg-surface-overlay animate-pulse-soft" />
              <div className="h-4 flex-1 rounded bg-surface-overlay animate-pulse-soft" style={{ animationDelay: `${i * 100}ms`, maxWidth: `${70 - i * 8}%` }} />
            </div>
          ))}
        </div>
      )}

      {/* Error state — softer UX, not a red alert */}
      {!loading && error && (
        <div className="flex items-center gap-2 text-text-muted" id="trending-error">
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126z" />
          </svg>
          <p className="text-sm">Could not load trending data. Will retry automatically.</p>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && items.length === 0 && (
        <p className="text-sm text-text-muted" id="trending-empty">No trending searches yet. Try searching!</p>
      )}

      {/* Trending list */}
      {!loading && !error && items.length > 0 && (
        <div className="space-y-1">
          {items.map((item, i) => {
            const barWidth = Math.max((item.score / maxScore) * 100, 8);
            return (
              <button
                key={item.query}
                onClick={() => onSelect(item.query)}
                className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors duration-100 hover:bg-surface-overlay"
                id={`trending-item-${i}`}
              >
                {/* Rank badge */}
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-overlay text-xs font-semibold text-text-muted group-hover:bg-accent-dim group-hover:text-accent transition-colors duration-100">
                  {i + 1}
                </span>

                {/* Query name and score bar */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[14px] text-text-secondary group-hover:text-text-primary transition-colors duration-100">
                      {item.query}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-text-muted">
                      {item.recentCount > 0 ? `${item.recentCount} recent` : `${item.historicalCount.toLocaleString()}`}
                    </span>
                  </div>

                  {/* Mini score bar */}
                  <div className="mt-1.5 h-1 w-full rounded-full bg-surface-overlay">
                    <div
                      className="h-1 rounded-full bg-accent-soft transition-all duration-500"
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
