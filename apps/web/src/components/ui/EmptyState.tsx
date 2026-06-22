import type { ReactNode } from "react";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  id?: string;
}

/**
 * EmptyState — intentional empty / error state display.
 *
 * Surfaces the empty state as a deliberate, designed moment rather than
 * blank space. The icon + copy tells users what happened and what to do.
 */
export function EmptyState({ icon, title, description, action, id }: EmptyStateProps) {
  return (
    <div
      id={id}
      className="flex flex-col items-center gap-3 py-8 text-center"
      role="status"
    >
      <span className="flex h-12 w-12 items-center justify-center rounded-xl border-2 border-ink/20 bg-paper-overlay text-ink-muted">
        {icon}
      </span>
      <div>
        <p
          className="text-sm font-semibold text-ink"
          style={{ fontFamily: "'Space Grotesk', sans-serif" }}
        >
          {title}
        </p>
        {description && (
          <p className="mt-0.5 text-xs text-ink-muted">{description}</p>
        )}
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
