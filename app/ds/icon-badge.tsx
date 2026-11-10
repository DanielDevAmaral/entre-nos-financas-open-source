"use client";
import type { HTMLAttributes, ReactNode } from "react";
import { cx, toneAttr, type Size, type Toned } from "./shared";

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
  const classes = cx(
    "ds-badge",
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
