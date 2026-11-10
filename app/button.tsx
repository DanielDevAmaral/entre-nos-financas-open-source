"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "default" | "primary" | "quiet" | "text";
/** Estados mutuamente exclusivos. loading/success/error desabilitam o clique. */
type State = "idle" | "loading" | "success" | "error";

const variantClass: Record<Variant, string> = {
  default: "",
  primary: "primary",
  quiet: "quiet",
  text: "text-button",
};

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  /** Qual estilo do projeto usar. Mapeia para as classes globais já existentes. */
  variant?: Variant;
  /** Estado da ação. idle é o normal; loading/success/error dão feedback visual
   *  e desabilitam o botão. O chamador controla a volta ao idle. */
  state?: State;
  /** Ícone opcional antes do texto (SVG/emoji). Some durante loading/success/error,
   *  que mostram o próprio glifo (spinner/✓/✕). */
  icon?: ReactNode;
  /** Atalho para state="loading" (compatibilidade). */
  busy?: boolean;
  /** Rótulos opcionais por estado; sem eles, o texto (children) não muda. */
  busyLabel?: ReactNode;
  successLabel?: ReactNode;
  errorLabel?: ReactNode;
  children: ReactNode;
};

/**
 * Botão do design system do projeto. Não inventa estilo: escolhe entre as
 * classes globais (`.primary`, `.quiet`, `.text-button`, ou o base) e repassa
 * qualquer prop nativa de `<button>`. Suporta ícone e os estados loading,
 * success e error (além de disabled nativo), que desabilitam o clique e trocam
 * o glifo/rótulo. A classe base `ds-button` isola o estilo de botões legados.
 */
export function Button({
  variant = "default",
  state = "idle",
  icon,
  busy = false,
  busyLabel,
  successLabel,
  errorLabel,
  children,
  className,
  type = "button",
  disabled,
  ...rest
}: ButtonProps) {
  const current: State = busy && state === "idle" ? "loading" : state;
  const inactive = current !== "idle";
  const classes = [
    "ds-button",
    variantClass[variant],
    current !== "idle" ? "is-" + current : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const label =
    current === "loading" && busyLabel !== undefined
      ? busyLabel
      : current === "success" && successLabel !== undefined
        ? successLabel
        : current === "error" && errorLabel !== undefined
          ? errorLabel
          : children;
  const glyph =
    current === "loading" ? (
      <span className="ds-button-spinner" aria-hidden="true" />
    ) : current === "success" ? (
      <span className="ds-button-glyph" aria-hidden="true">
        ✓
      </span>
    ) : current === "error" ? (
      <span className="ds-button-glyph" aria-hidden="true">
        ✕
      </span>
    ) : icon ? (
      <span className="ds-button-icon" aria-hidden="true">
        {icon}
      </span>
    ) : null;
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || inactive}
      className={classes}
      aria-busy={current === "loading" || undefined}
    >
      {glyph}
      <span className="ds-button-label">{label}</span>
    </button>
  );
}
