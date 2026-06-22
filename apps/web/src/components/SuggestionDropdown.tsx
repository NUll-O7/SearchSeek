import type { Suggestion } from "../api";
import { StatusBadge } from "./ui";

interface SuggestionDropdownProps {
  suggestions: Suggestion[];
  activeIndex: number;
  onSelect: (query: string) => void;
  onHover: (index: number) => void;
  visible: boolean;
  /** Current search query — used to bold the matching prefix in each result */
  query: string;
}

/**
 * Renders the query prefix as bold and the remaining suffix as normal text.
 * Clamped to exact prefix match (case-insensitive) to avoid false highlights.
 */
function HighlightPrefix({ text, prefix }: { text: string; prefix: string }) {
  if (!prefix || !text.toLowerCase().startsWith(prefix.toLowerCase())) {
    return <span>{text}</span>;
  }
  return (
    <>
      <strong className="font-semibold text-ink">{text.slice(0, prefix.length)}</strong>
      <span className="text-ink-muted">{text.slice(prefix.length)}</span>
    </>
  );
}

export function SuggestionDropdown({
  suggestions,
  activeIndex,
  onSelect,
  onHover,
  visible,
  query,
}: SuggestionDropdownProps) {
  if (!visible) return null;

  return (
    /**
     * Design intent: floating panel that feels layered above the search box.
     * Ink border + comic-shadow (slightly reduced) maintains the panel language
     * without competing with the search box's own framing.
     * Active item: 3px left accent bar + accent-dim fill for clear keyboard focus.
     */
    <ul
      className="
        absolute z-20 mt-2 w-full overflow-hidden
        rounded-xl border-2 border-ink/80 bg-paper-raised
        comic-shadow
        animate-fade-in-down
      "
      role="listbox"
      id="suggestion-list"
      aria-label="Search suggestions"
    >
      {suggestions.length === 0 ? (
        <li className="flex items-center gap-2 px-5 py-4 text-sm text-ink-muted">
          <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          No suggestions for "{query}"
        </li>
      ) : (
        suggestions.map((s, i) => {
          const isActive = i === activeIndex;
          // Items with a non-zero score field are from trending mode
          const isTrending = s.score !== undefined && s.score > 0;
          const scoreLabel = s.score !== undefined
            ? s.score.toFixed(1)
            : s.count.toLocaleString();

          return (
            <li
              key={s.query}
              role="option"
              aria-selected={isActive}
              className={`
                relative flex cursor-pointer items-center gap-3 px-5 py-3
                text-[14px] transition-colors duration-100
                ${isActive
                  ? "bg-accent-dim text-ink"
                  : "text-ink-muted hover:bg-paper-overlay hover:text-ink"
                }
              `}
              onMouseEnter={() => onHover(i)}
              onClick={() => onSelect(s.query)}
              id={`suggestion-${i}`}
            >
              {/* Active state: left accent bar */}
              {isActive && (
                <span
                  className="absolute left-0 top-0 h-full w-1 rounded-r bg-accent"
                  aria-hidden
                />
              )}

              {/* Search icon */}
              <svg
                className={`h-4 w-4 shrink-0 ${isActive ? "text-accent" : "text-ink-faint"}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
                aria-hidden
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>

              {/* Query text with bolded prefix */}
              <span className="flex-1 truncate">
                <HighlightPrefix text={s.query} prefix={query} />
              </span>

              {/* Right-side: badge + score */}
              <span className="flex shrink-0 items-center gap-1.5">
                {isTrending && <StatusBadge variant="trending" />}
                <span
                  className="text-xs tabular-nums text-ink-faint"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                >
                  {scoreLabel}
                </span>
              </span>
            </li>
          );
        })
      )}
    </ul>
  );
}
