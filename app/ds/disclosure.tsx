"use client";
import type { ReactNode } from "react";

type DisclosureProps = {
  /** Texto do gatilho (summary). */
  summary: ReactNode;
  /** Começa aberto. */
  open?: boolean;
  children: ReactNode;
};

/**
 * Bloco colapsável nativo (details/summary): acessível de graça, sem estado
 * controlado. A setinha ↓/↑ e o estilo vêm do family.css.
 */
export function Disclosure({ summary, open, children }: DisclosureProps) {
  return (
    <details className="ds-disc" open={open}>
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
