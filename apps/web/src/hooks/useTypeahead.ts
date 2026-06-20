import { useEffect, useState, useCallback, useRef } from "react";
import type { Suggestion } from "../api";
import { fetchSuggestions } from "../api";

interface UseTypeaheadOptions {
  debounceMs?: number;
  mode?: "base" | "trending";
}

export function useTypeahead({ debounceMs = 300, mode = "base" }: UseTypeaheadOptions = {}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<"cache" | "database" | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);

  const loadSuggestions = useCallback(
    async (prefix: string) => {
      if (prefix.length < 1) {
        setSuggestions([]);
        setSource(null);
        setLatencyMs(null);
        return;
      }

      abortRef.current?.abort();
      abortRef.current = new AbortController();

      setLoading(true);
      setError(null);

      try {
        const data = await fetchSuggestions(prefix, mode);
        setSuggestions(data.suggestions);
        setSource(data.source);
        setLatencyMs(data.latencyMs);
        setActiveIndex(-1);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load suggestions");
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    },
    [mode]
  );

  useEffect(() => {
    const timer = setTimeout(() => loadSuggestions(query), debounceMs);
    return () => clearTimeout(timer);
  }, [query, debounceMs, loadSuggestions]);

  const handleKeyDown = (e: React.KeyboardEvent, onSelect: (q: string) => void) => {
    if (suggestions.length === 0) return;

    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, -1));
        break;
      case "Enter":
        if (activeIndex >= 0) {
          e.preventDefault();
          onSelect(suggestions[activeIndex].query);
        }
        break;
      case "Escape":
        setSuggestions([]);
        setActiveIndex(-1);
        break;
    }
  };

  return {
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
  };
}
