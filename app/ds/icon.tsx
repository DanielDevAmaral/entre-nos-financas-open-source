"use client";
import { cx } from "./shared";

export type IconName =
  | "plus" | "minus" | "check" | "close" | "left" | "right" | "up" | "down"
  | "eye" | "undo" | "flag" | "info" | "pause" | "play" | "alert" | "spark" | "layers" | "calendar" | "card";

const PATHS: Record<IconName, string> = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  eye: "M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  undo: "M9 7H5V3M5.3 7A8 8 0 1 1 4 12",
  flag: "M5 21V4m0 0h11l-2 4 2 4H5",
  info: "M12 11v6m0-10v.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  pause: "M9 5v14M15 5v14",
  play: "M7 5l12 7-12 7V5Z",
  up: "M6 15l6-6 6 6",
  down: "M6 9l6 6 6-6",
  alert: "M12 9v4m0 4v.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  spark: "M12 3v4m0 10v4M3 12h4m10 0h4",
  layers: "M12 3 3 8l9 5 9-5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  calendar: "M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z",
  card: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm0 3h18M7 15h3",
};

/**
 * Ícone SVG de traço (24×24, 1.75). Sem `title` fica escondido de leitor de
 * tela; com `title` vira imagem nomeada. Não é botão: para ação use IconButton.
 */
export function Icon({
  name,
  size = 18,
  title,
  className,
}: {
  name: IconName;
  size?: number;
  title?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      className={cx("ds-icon", className)}
    >
      {title ? <title>{title}</title> : null}
      <path d={PATHS[name]} />
    </svg>
  );
}
