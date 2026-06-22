import type { ReactNode } from "react";

interface PanelProps {
  children: ReactNode;
  className?: string;
  /** ink-border + offset shadow — the "comic print depth" effect */
  variant?: "default" | "inset" | "accent" | "error" | "success";
  id?: string;
}

/**
 * Panel — the primary comic-style card primitive.
 *
 * Design intent: replicates the feel of a printed comic panel with a bold
 * 2px ink border and a 4px offset box-shadow. Variants let specific states
 * (error, success) carry colour without the parent needing to know the palette.
 */
export function Panel({ children, className = "", variant = "default", id }: PanelProps) {
  const variantClasses: Record<NonNullable<PanelProps["variant"]>, string> = {
    default: "border-ink bg-paper-raised comic-shadow",
    inset:   "border-ink/20 bg-paper-overlay",
    accent:  "border-accent bg-paper-raised comic-shadow-accent",
    error:   "border-red-400   bg-red-50   comic-shadow-error",
    success: "border-emerald-500 bg-emerald-50 comic-shadow-success",
  };

  return (
    <div
      id={id}
      className={`rounded-xl border-2 ${variantClasses[variant]} ${className}`}
    >
      {children}
    </div>
  );
}
