interface SearchResultProps {
  result: string | null;
  error: string | null;
  loading: boolean;
}

export function SearchResult({ result, error, loading }: SearchResultProps) {
  if (loading) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface-raised p-5 animate-fade-in-up">
        <div className="flex items-center gap-3 text-text-secondary">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
          <span className="text-sm">Submitting search…</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-900/40 bg-red-950/20 p-5 animate-fade-in-up" role="alert" id="search-error">
        <div className="flex items-center gap-3">
          <svg className="h-5 w-5 shrink-0 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
          </svg>
          <p className="text-sm text-red-400">{error}</p>
        </div>
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className="rounded-xl border border-border-subtle bg-surface-raised p-5 animate-fade-in-up" id="search-result">
      <div className="flex items-start gap-3">
        {/* Check circle icon */}
        <svg className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <div>
          <p className="text-sm font-medium text-text-secondary">Search recorded</p>
          <p className="mt-1 text-[15px]">
            <span className="font-mono text-accent">{result}</span>
            <span className="text-text-muted"> — count updated asynchronously via batch writer.</span>
          </p>
        </div>
      </div>
    </div>
  );
}
