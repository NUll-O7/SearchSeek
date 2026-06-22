type BadgeVariant = "live" | "async" | "cache" | "db" | "trending" | "error";

interface StatusBadgeProps {
  variant: BadgeVariant;
  className?: string;
}

/**
 * StatusBadge — small pill that communicates system behavior visually.
 *
 * These labels ("LIVE", "ASYNC", "CACHE") serve dual purpose:
 *   1. Comic-inspired decorative accent on the relevant data
 *   2. Honest communication of the distributed system's behavior
 *      (e.g., counts update asynchronously via batch writer)
 */
const VARIANTS: Record<BadgeVariant, { label: string; classes: string }> = {
  live:     { label: "LIVE",     classes: "bg-emerald-50 text-emerald-700 border-emerald-500" },
  async:    { label: "ASYNC",    classes: "bg-amber-50  text-amber-700  border-amber-500"   },
  cache:    { label: "CACHE",    classes: "bg-sky-50    text-sky-700    border-sky-500"     },
  db:       { label: "DB",       classes: "bg-violet-50 text-violet-700 border-violet-500"  },
  trending: { label: "TRENDING", classes: "bg-rose-50   text-rose-700   border-rose-400"   },
  error:    { label: "ERROR",    classes: "bg-red-50    text-red-700    border-red-400"     },
};

export function StatusBadge({ variant, className = "" }: StatusBadgeProps) {
  const { label, classes } = VARIANTS[variant];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 font-label text-[10px] font-semibold tracking-wider ${classes} ${className}`}
      style={{ fontFamily: "'Space Grotesk', sans-serif", letterSpacing: "0.08em" }}
    >
      {label}
    </span>
  );
}
