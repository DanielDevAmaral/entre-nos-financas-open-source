"use client";
import { useId, useState } from "react";
import { Collapse } from "./collapse";
import { Icon, type IconName } from "./icon";
import { cx, type ReactNode } from "./shared";

export type StatRow = { label: string; value: string };

/**
 * Coluna de métrica dentro de <Stats>. Pure Tailwind v4 sobre tokens --ui-*.
 */
export function Stat({
  title,
  value,
  icon,
  tone,
  caption,
  neg,
  rows,
  collapsible = false,
  defaultOpen = false,
  open,
  onOpenChange,
}: {
  title: string;
  value: ReactNode;
  icon?: IconName;
  tone?: "ok" | "danger";
  caption?: ReactNode;
  neg?: boolean;
  rows?: StatRow[];
  collapsible?: boolean;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = open ?? internalOpen;
  const detailsId = useId();
  const hasRows = !!(rows && rows.length > 0);
  const canCollapse = collapsible && hasRows;

  const header = (
    <span className="flex w-full items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted sm:gap-2">
      {icon ? (
        <span
          className={cx(
            "inline-flex size-6 shrink-0 items-center justify-center rounded-full",
            tone === "ok" && "bg-ok-bg text-ok",
            tone === "danger" && "bg-danger-bg text-danger",
            !tone && "bg-surface-2 text-muted",
          )}
        >
          <Icon name={icon} size={14} />
        </span>
      ) : null}
      <span>{title}</span>
      {canCollapse ? (
        <Icon
          name="down"
          size={14}
          className={cx(
            "ml-auto shrink-0 opacity-75 transition-transform duration-(--ds-dur)",
            isOpen && "rotate-180",
          )}
        />
      ) : null}
    </span>
  );

  const amount = (
    <span
      className={cx(
        "block font-numeric text-[1.1875rem] leading-tight font-semibold tracking-tight tabular-nums sm:text-[1.75rem]",
        neg ? "text-danger" : "text-ink",
      )}
    >
      {value}
    </span>
  );

  const sub = caption ? (
    <span className="block text-xs leading-relaxed text-muted">{caption}</span>
  ) : null;

  const list = hasRows ? (
    <dl className="mt-3 grid gap-1.5 border-t border-border pt-3 text-xs">
      {rows.map((r, i) => (
        <div
          key={i}
          className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 sm:flex-nowrap sm:gap-x-4"
        >
          <dt className="min-w-0 text-muted">{r.label}</dt>
          <dd className="m-0 shrink-0 font-numeric font-medium tabular-nums text-ink">
            {r.value}
          </dd>
        </div>
      ))}
    </dl>
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-1 p-3.5 sm:p-5">
      {canCollapse ? (
        <>
          <button
            type="button"
            className="flex w-full cursor-pointer flex-col gap-1 rounded-xl text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-expanded={isOpen}
            aria-controls={detailsId}
            onClick={() => {
              const next = !isOpen;
              if (open === undefined) setInternalOpen(next);
              onOpenChange?.(next);
            }}
          >
            {header}
            {amount}
            {sub}
          </button>
          <Collapse id={detailsId} open={isOpen}>
            {list}
          </Collapse>
        </>
      ) : (
        <>
          {header}
          {amount}
          {sub}
          {list}
        </>
      )}
    </div>
  );
}

/** Cartão de métricas lado a lado no desktop e empilhado no celular. */
export function Stats({
  label,
  grid4,
  columns,
  children,
}: {
  label?: string;
  grid4?: boolean;
  columns?: 2 | 3 | 4;
  children: ReactNode;
}) {
  const cols = columns ?? (grid4 ? 4 : 2);
  return (
    <section
      aria-label={label}
      className={cx(
        "w-full overflow-hidden rounded-2xl border border-border bg-surface",
        cols === 4
          ? "grid grid-cols-2 divide-x divide-y divide-border lg:grid-cols-4 lg:divide-y-0"
          : cols === 3
            ? "grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0"
            : "grid grid-cols-2 divide-x divide-border",
      )}
    >
      {children}
    </section>
  );
}
