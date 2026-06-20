interface SearchBoxProps {
  query: string;
  onChange: (value: string) => void;
  onSearch: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  loading: boolean;
}

export function SearchBox({ query, onChange, onSearch, onKeyDown, loading }: SearchBoxProps) {
  return (
    <div className="flex gap-3">
      <div className="relative flex-1">
        {/* Magnifying glass icon */}
        <svg
          className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-text-muted transition-colors"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
        </svg>

        <input
          type="text"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            onKeyDown(e);
            if (e.key === "Enter" && !e.defaultPrevented) onSearch();
          }}
          placeholder="Search anything…"
          className="w-full rounded-xl border border-border-subtle bg-surface-raised pl-12 pr-5 py-4 text-[15px] text-text-primary placeholder-text-muted outline-none transition-all duration-200 focus:border-accent-soft focus:ring-2 focus:ring-accent-dim"
          aria-label="Search input"
          aria-autocomplete="list"
          id="search-input"
        />

        {/* Loading spinner */}
        {loading && (
          <div className="absolute right-4 top-1/2 -translate-y-1/2">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          </div>
        )}
      </div>

      <button
        onClick={onSearch}
        className="rounded-xl bg-accent px-6 py-4 text-[15px] font-medium text-white transition-all duration-200 hover:brightness-110 active:scale-[0.97]"
        id="search-button"
      >
        Search
      </button>
    </div>
  );
}
