"use client";
import type { HTMLAttributes, ReactNode } from "react";
import { cx, daisyTone, toneAttr, type Size, type Toned } from "./shared";

type IconBadgeProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> &
  Toned & {
    /** Glifo: emoji, letra ou SVG. */
    icon: ReactNode;
    size?: Size;
    /** Fundo sólido no tom (texto em on-accent) em vez do fundo rebaixado. */
    solid?: boolean;
  };

/**
 * Quadradinho tonal com um glifo no centro. A cor vem do tom (data-tone) via
 * family.css; nunca inline. "md" é o default do CSS, então só sm/lg viram
 * classe.
 */
export function IconBadge({
  icon,
  tone,
  size,
  solid,
  className,
  ...rest
}: IconBadgeProps) {
  // Cor de DADO (data-cat, vinda do Row catColor) fica no CSS antigo: o
  // badge-soft do daisy sobrescreveria o fundo tingido pela cor da categoria.
  const daisy = !("data-cat" in rest);
  const color = tone ? daisyTone[tone] : null;
  const classes = cx(
    "ds-badge",
    daisy && "badge aspect-square p-0",
    daisy && (solid ? (color ? `badge-${color}` : "badge-neutral") : "badge-soft"),
    daisy && !solid && color && `badge-${color}`,
    // O tamanho quadrado e o raio antigos continuam: o raio do tema é 0.
    daisy && size === "sm" && "badge-sm size-7 rounded-[9px]",
    daisy && size === "lg" && "badge-lg size-10 rounded-xl",
    daisy && !size && "size-[34px] rounded-[var(--family-radius-sm)]",
    size === "sm" && "sm",
    size === "lg" && "lg",
    solid && "solid",
    className,
  );
  return (
    <span {...rest} className={classes} {...toneAttr(tone)}>
      {icon}
    </span>
  );
}
