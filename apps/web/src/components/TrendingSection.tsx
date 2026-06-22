import type { TrendingItem } from "../api";
import { Panel } from "./ui/Panel";
import { SectionLabel } from "./ui/SectionLabel";
import { StatusBadge } from "./ui/StatusBadge";
import { EmptyState } from "./ui/EmptyState";

interface TrendingSectionProps {
  items: TrendingItem[];
  loading: boolean;
  error: string | null;
  onSelect: (query: string) => void;
}

/**
 * TrendingSection — comic-inspired analytics board.
 *
 * Design intent:
 *  - Rank badges: top 3 get accent fill; the rest get muted fills.
 *    This creates a "collectible card" feel — rank 1 reads as gold tier.
 *  - Score bars: thicker (h-2) and accent-coloured with smooth transitions.
 *  - LIVE badge appears when recentCount > 0 (i.e., data is freshly
 *    trending within the recent window), communicating real-time signal.
 *  - Loading skeletons use staggered pulse delays for organic feel.
 *  - EmptyState and error use the shared primitive for consistency.
 */
export function TrendingSection({ items, loading, error, onSelect }: TrendingSectionProps) {
  const maxScore = items.length > 0 ? Math.max(...items.map((i) => i.score)) : 1;

  // Rank badge colour tiers: top-3 get accent; rest get muted ink style
  function rankBadgeClass(rank: number): string {
    if (rank === 1) return "bg-rose-100 text-rose-700 border-rose-400";
    if (rank === 2) return "bg-ink/80 text-paper border-ink/80";
    if (rank === 3) return "bg-ink/50 text-paper border-ink/50";
    return "bg-paper-overlay text-ink-muted border-ink/15";
  }

  return (
    <Panel
      id="trending-section"
      className="mt-8 overflow-hidden"
    >
      {/* Panel header */}
      <div className="flex items-center justify-between border-b-2 border-ink/10 px-6 py-4">
        <SectionLabel accent>Trending Now</SectionLabel>
        <span
          className="text-xs text-ink-faint"
          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          title="Auto-refreshes every 30 seconds"
        >
          ↻ 30 s
        </span>
      </div>

      <div className="px-6 py-5">
        {/* ── Loading skeleton ── */}
        {loading && (
          <div className="space-y-3" aria-label="Loading trending data" aria-busy>
            {[...Array(5)].map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="h-7 w-7 rounded-lg bg-paper-overlay animate-pulse-soft flex-shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div
                    className="h-3 rounded bg-paper-overlay animate-pulse-soft"
                    style={{
                      animationDelay: `${i * 80}ms`,
                      maxWidth: `${72 - i * 10}%`,
                    }}
                  />
                  <div
                    className="h-2 rounded-full bg-paper-overlay animate-pulse-soft"
                    style={{
                      animationDelay: `${i * 80 + 40}ms`,
                      maxWidth: `${60 - i * 10}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Error state ── */}
        {!loading && error && (
          <EmptyState
            id="trending-error"
            icon={
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126z" />
              </svg>
            }
            title="Trending unavailable"
            description="Could not load trending data — will retry automatically."
          />
        )}

        {/* ── Empty state ── */}
        {!loading && !error && items.length === 0 && (
          <EmptyState
            id="trending-empty"
            icon={
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.047 8.287 8.287 0 009 9.601a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" />
              </svg>
            }
            title="No trending searches yet"
            description="Submit a few searches to see the trending board populate."
          />
        )}

        {/* ── Trending list ── */}
        {!loading && !error && items.length > 0 && (
          <div className="space-y-1.5">
            {items.map((item, i) => {
              const rank = i + 1;
              const barWidth = Math.max((item.score / maxScore) * 100, 6);
              const isLive = item.recentCount > 0;

              return (
                <button
                  key={item.query}
                  onClick={() => onSelect(item.query)}
                  className="
                    group flex w-full items-center gap-3
                    rounded-lg px-3 py-2.5 text-left
                    transition-all duration-150
                    hover:bg-accent-dim hover:translate-x-0.5
                  "
                  id={`trending-item-${i}`}
                >
                  {/* Rank badge — top-3 get special treatment */}
                  <span
                    className={`
                      flex h-7 w-7 shrink-0 items-center justify-center
                      rounded-lg border-2 text-xs font-bold
                      transition-all duration-150
                      ${rankBadgeClass(rank)}
                    `}
                    style={{ fontFamily: "'Space Grotesk', sans-serif" }}
                    aria-label={`Rank ${rank}`}
                  >
                    {rank}
                  </span>

                  {/* Query + score bar */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] font-medium text-ink group-hover:text-accent transition-colors duration-150">
                        {item.query}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isLive && <StatusBadge variant="live" />}
                        <span
                          className="text-xs tabular-nums text-ink-faint"
                          style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          title={`Historical: ${item.historicalCount.toLocaleString()} · Recent: ${item.recentCount}`}
                        >
                          {isLive
                            ? `+${item.recentCount}`
                            : item.historicalCount.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Score bar — thicker, accent-coloured */}
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-paper-overlay">
                      <div
                        className="h-1.5 rounded-full bg-accent transition-all duration-500"
                        style={{ width: `${barWidth}%` }}
                        role="meter"
                        aria-valuenow={item.score}
                        aria-valuemax={maxScore}
                        aria-label={`Score: ${item.score.toFixed(1)}`}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}
