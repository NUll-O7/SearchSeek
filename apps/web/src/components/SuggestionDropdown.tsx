import type { Suggestion } from "../api";

interface SuggestionDropdownProps {
  suggestions: Suggestion[];
  activeIndex: number;
  onSelect: (query: string) => void;
  onHover: (index: number) => void;
  visible: boolean;
}

export function SuggestionDropdown({
  suggestions,
  activeIndex,
  onSelect,
  onHover,
  visible,
}: SuggestionDropdownProps) {
  if (!visible) return null;

  return (
    <ul
      className="absolute z-10 mt-2 w-full overflow-hidden rounded-xl border border-border-subtle bg-surface-raised shadow-2xl shadow-black/30 animate-fade-in-down"
      role="listbox"
      id="suggestion-list"
    >
      {suggestions.length === 0 ? (
        <li className="px-5 py-3.5 text-sm text-text-muted">No suggestions</li>
      ) : (
        suggestions.map((s, i) => (
          <li
            key={s.query}
            role="option"
            aria-selected={i === activeIndex}
            className={`flex cursor-pointer items-center gap-3 px-5 py-3 text-[14px] transition-colors duration-100 ${
              i === activeIndex
                ? "bg-accent-dim/40 text-text-primary"
                : "text-text-secondary hover:bg-surface-overlay hover:text-text-primary"
            }`}
            onMouseEnter={() => onHover(i)}
            onClick={() => onSelect(s.query)}
            id={`suggestion-${i}`}
          >
            {/* Search icon per item */}
            <svg className="h-4 w-4 shrink-0 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>

            <span className="flex-1 truncate">{s.query}</span>

            <span className="shrink-0 text-xs text-text-muted">
              {s.score !== undefined ? `${s.score.toFixed(1)}` : `${s.count.toLocaleString()}`}
            </span>
          </li>
        ))
      )}
    </ul>
  );
}
