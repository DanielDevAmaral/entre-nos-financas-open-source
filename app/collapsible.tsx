"use client";
import {
  useEffect,
  useState,
  type ReactNode,
  type DetailsHTMLAttributes,
} from "react";

type Variant = "inline" | "card";

type CollapsibleProps = Omit<
  DetailsHTMLAttributes<HTMLDetailsElement>,
  "onToggle" | "children" | "open"
> & {
  /**
   * Cabeçalho clicável. No `inline` é o conteúdo do summary; no `card` é o
   * título (com `description` abaixo).
   */
  summary: ReactNode;
  /** Só no `card`: subtítulo mostrado abaixo do título. */
  description?: ReactNode;
  /** `inline` (default): summary discreto. `card`: cartão com chevron. */
  variant?: Variant;
  /** Controlado: estado aberto. Para não-controlado, use `defaultOpen`. */
  open?: boolean;
  /** Não-controlado: estado inicial. */
  defaultOpen?: boolean;
  /** Notifica a mudança de estado (aberto/fechado). */
  onOpenChange?: (open: boolean) => void;
  /**
   * Só não-controlado: abre automaticamente quando `location.hash` começa com
   * este prefixo (ex. `"#card-"` para deep-link de cartão).
   */
  revealOnHash?: string;
  /** Só no `card`: realça a borda quando aberto (destaque de seção ativa). */
  activeBorder?: boolean;
  children: ReactNode;
};

/**
 * Bloco expansível único do projeto, sobre o `<details>/<summary>` nativo
 * (acessibilidade de graça: o summary já é o controle com estado). Dois
 * visuais via `variant`:
 *
 * - `inline` (default): summary discreto dentro de formulários/listas.
 * - `card`: cartão com título, descrição opcional e chevron — substitui os
 *   antigos `HomeDisclosure` e `ProfileCard`.
 *
 * Controlado (`open` + `onOpenChange`, ex. accordion de perfil) ou
 * não-controlado (`defaultOpen`, com `revealOnHash` opcional).
 */
export function Collapsible({
  summary,
  description,
  variant = "inline",
  open,
  defaultOpen = false,
  onOpenChange,
  revealOnHash,
  activeBorder = false,
  children,
  className,
  ...rest
}: CollapsibleProps) {
  const controlled = open !== undefined;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = controlled ? open : internalOpen;

  useEffect(() => {
    if (controlled || !revealOnHash) return;
    const reveal = () => {
      if (location.hash.startsWith(revealOnHash)) setInternalOpen(true);
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [controlled, revealOnHash]);

  const classes = [
    "ui-collapsible",
    `ui-collapsible--${variant}`,
    activeBorder ? "ui-collapsible--active-border" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <details
      {...rest}
      className={classes}
      open={isOpen}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (!controlled) setInternalOpen(next);
        onOpenChange?.(next);
      }}
    >
      <summary>
        {variant === "card" ? (
          <>
            <span className="ui-collapsible-heading">
              <strong>{summary}</strong>
              {description && <small>{description}</small>}
            </span>
            <svg
              className="ui-collapsible-chevron"
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </>
        ) : (
          summary
        )}
      </summary>
      {variant === "card" ? (
        <div className="ui-collapsible-body">{children}</div>
      ) : (
        children
      )}
    </details>
  );
}
