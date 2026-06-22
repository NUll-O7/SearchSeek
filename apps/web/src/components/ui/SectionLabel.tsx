interface SectionLabelProps {
  children: string;
  className?: string;
  /** Optional left-side accent marker line */
  accent?: boolean;
}

/**
 * SectionLabel — graphic-novel chapter-header style.
 *
 * Renders text in Bebas Neue with a subtle left border strip (accent mode)
 * or as an inline caption tag. Keeps section hierarchy legible at a glance
 * without overwhelming the content below it.
 */
export function SectionLabel({ children, className = "", accent = false }: SectionLabelProps) {
  return (
    <div
      className={`flex items-center gap-2.5 ${className}`}
      aria-label={`Section: ${children}`}
    >
      {accent && (
        <span className="block h-5 w-1 rounded-sm bg-accent flex-shrink-0" aria-hidden />
      )}
      <span
        className="font-display text-xl tracking-widest text-ink uppercase"
        style={{ fontFamily: "'Bebas Neue', sans-serif", letterSpacing: "0.12em" }}
      >
        {children}
      </span>
    </div>
  );
}
