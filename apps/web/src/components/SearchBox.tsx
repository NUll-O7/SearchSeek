interface SearchBoxProps {
  query: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  loading: boolean;
}

/**
 * SearchBox — the visual hero of the dashboard.
 *
 * Design intent:
 *  - Wrapped in a Panel with ink border + comic-shadow for prominence
 *  - Caption tag ("SEARCH SIGNAL") creates graphic-novel framing without
 *    being cartoonish — it also hints at the distributed signal pipeline
 *  - Tactile search button: 2px border + 2px offset shadow lifts it off
 *    the page; active:translate ensures the shadow "depresses" on click
 *  - Loading spinner sits inside the input right-edge, non-disruptive
 */
export function SearchBox({ query, onChange, onSearch, onKeyDown, loading }: SearchBoxProps) {
  return (
    <div className="w-full">
      {/* Caption tag — comic-panel framing label */}
      <div className="mb-2 inline-flex items-center gap-1.5">
        <span
          className="rounded-sm border border-ink/30 bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-white"
          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          aria-hidden
        >
          Search Signal
        </span>
      </div>

      {/* Search row */}
      <div className="flex gap-3">
        {/* Input wrapper */}
        <div className="relative flex-1">
          {/* Magnifying glass icon */}
          <svg
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted transition-colors"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"
            />
          </svg>

          <input
            type="text"
            value={query}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              onKeyDown(e);
              if (e.key === "Enter" && !e.defaultPrevented) onSearch();
            }}
            placeholder="Type to search…"
            className="
              w-full rounded-xl border-2 border-ink/20 bg-paper-raised
              pl-12 pr-12 py-4
              text-[15px] font-medium text-ink placeholder-ink-faint
              outline-none
              transition-all duration-200
              focus:border-accent focus:ring-0
              hover:border-ink/40
            "
            aria-label="Search input"
            aria-autocomplete="list"
            aria-controls="suggestion-list"
            id="search-input"
            autoComplete="off"
          />

          {/* Loading spinner — inside input right edge */}
          {loading && (
            <div className="absolute right-4 top-1/2 -translate-y-1/2" aria-label="Loading suggestions">
              <div className="h-4 w-4 rounded-full border-2 border-accent border-t-transparent animate-spin-slow" />
            </div>
          )}
        </div>

        {/* Search button — tactile comic style */}
        <button
          onClick={onSearch}
          className="
            rounded-xl border-2 border-ink bg-accent
            px-7 py-4
            text-[14px] font-semibold uppercase tracking-wider text-white
            comic-shadow-sm
            transition-all duration-150
            hover:bg-accent-soft hover:-translate-y-0.5 hover:comic-shadow
            active:translate-x-0.5 active:translate-y-0.5 active:shadow-none
          "
          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          id="search-button"
          aria-label="Submit search"
        >
          Search
        </button>
      </div>
    </div>
  );
}
