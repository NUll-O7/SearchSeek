import { Panel } from "./ui/Panel";
import { StatusBadge } from "./ui/StatusBadge";

interface SearchResultProps {
  result: string | null;
  error: string | null;
  loading: boolean;
}

/**
 * SearchResult — polished status card that surfaces system behavior.
 *
 * Design intent:
 *  - Each state (loading / error / success) is visually distinct enough
 *    to read at a glance — useful during an HLD demo
 *  - The "ASYNC" StatusBadge on success explicitly communicates that the
 *    batch writer handles count updates asynchronously — a key design point
 *  - JetBrains Mono for the result message maintains technical identity
 *  - Panel variant carries the semantic color (success=green, error=red)
 *    so this component doesn't need one-off colour overrides
 */
export function SearchResult({ result, error, loading }: SearchResultProps) {
  if (loading) {
    return (
      <Panel variant="default" className="p-5 animate-slide-up">
        <div className="flex items-center gap-4">
          {/* Spinner */}
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-ink/15 bg-paper-overlay"
            aria-hidden
          >
            <div className="h-4 w-4 rounded-full border-2 border-accent border-t-transparent animate-spin-slow" />
          </div>
          <div>
            <p
              className="text-xs font-semibold uppercase tracking-widest text-ink-muted"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Transmitting
            </p>
            <p className="mt-0.5 text-sm text-ink">Submitting search to the pipeline…</p>
          </div>
        </div>
      </Panel>
    );
  }

  if (error) {
    return (
      <Panel variant="error" className="p-5 animate-slide-up" id="search-error">
        <div className="flex items-start gap-3" role="alert">
          {/* Error icon */}
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-400 bg-red-50">
            <svg className="h-4 w-4 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p
                className="text-xs font-semibold uppercase tracking-wider text-red-700"
                style={{ fontFamily: "'Space Grotesk', sans-serif" }}
              >
                Search Failed
              </p>
              <StatusBadge variant="error" />
            </div>
            <p className="mt-1 text-sm text-red-600">{error}</p>
          </div>
        </div>
      </Panel>
    );
  }

  if (!result) return null;

  return (
    <Panel variant="success" className="p-5 animate-slide-up" id="search-result">
      <div className="flex items-start gap-3">
        {/* Check icon */}
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-emerald-500 bg-emerald-50">
          <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>

        <div className="min-w-0 flex-1">
          {/* Header row: label + badge */}
          <div className="flex flex-wrap items-center gap-2">
            <p
              className="text-xs font-semibold uppercase tracking-wider text-emerald-700"
              style={{ fontFamily: "'Space Grotesk', sans-serif" }}
            >
              Search recorded
            </p>
            <StatusBadge variant="async" />
          </div>

          {/* Result message */}
          <p
            className="mt-1.5 text-sm text-emerald-900"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {result}
          </p>

          {/* Explanatory note */}
          <p className="mt-1 text-xs text-emerald-600/80">
            Count update queued via Redis Streams — batch writer flushes every 5 s.
          </p>
        </div>
      </div>
    </Panel>
  );
}
