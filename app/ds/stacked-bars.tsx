"use client";
import { useId } from "react";
import { barGeometry, usedLayers } from "./stacked-bars-model.ts";
import type { BarLayer } from "./types.ts";
import { useElementWidth } from "./use-element-width.ts";
import { useTween } from "./use-motion.ts";

export type { BarLayer } from "./types.ts";

const TOP = 26;
const BASE_GAP = 6;

/**
 * Barras empilhadas por coluna, com contorno tracejado de comparação e camadas
 * estimadas hachuradas. As alturas vão até o valor novo e as colunas novas
 * crescem do zero. O SVG é decorativo: a seleção é feita por botões sob o
 * gráfico. Não sabe o que as camadas significam.
 */
export function StackedBars({
  label,
  columns,
  columnLabels,
  layers,
  values,
  ghost,
  selected,
  onSelect,
  footnotes,
  formatTotal,
  formatShortTotal,
  height = 240,
  minColumnWidth = 46,
  ghostLabel,
}: {
  label: string;
  columns: string[];
  columnLabels: string[];
  layers: BarLayer[];
  values: number[][];
  ghost?: (number | null)[];
  selected: number;
  onSelect: (i: number) => void;
  footnotes?: (string | null)[];
  formatTotal: (v: number) => string;
  /** Com mais de 12 colunas, o total das não selecionadas usa este formato curto (sem ele, só a selecionada mostra). */
  formatShortTotal?: (v: number) => string;
  height?: number;
  minColumnWidth?: number;
  ghostLabel?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const [ref, w] = useElementWidth<HTMLDivElement>(800);
  const n = columns.length;
  const L = layers.length;
  const base = height - BASE_GAP;

  const target = barGeometry({ values, ghost, width: w, height, top: TOP, bottom: base, minColumnWidth });
  const flat = useTween(values.flat(), 420, "zero");
  const shown = Array.from({ length: n }, (_, c) => Array.from({ length: L }, (_, l) => flat[c * L + l] ?? 0));
  const geo = barGeometry({ values: shown, ghost, width: w, height, top: TOP, bottom: base, minColumnWidth, max: target.max });
  const { width: W, col, barW } = target;
  const k = (base - TOP) / target.max;

  const used = usedLayers(values, L);
  const hasGhost = (ghost ?? []).some((g) => g !== null && g !== undefined);
  const sel = Math.min(Math.max(0, selected), Math.max(0, n - 1));

  return (
    <div className="ds-reset ds-bars">
      <div ref={ref} className="ds-bars-scroll" role="group" aria-label={label}>
        <svg width={W} height={height} viewBox={`0 0 ${W} ${height}`} aria-hidden>
          <defs>
            {layers.map((l, j) =>
              l.estimate ? (
                <pattern key={l.key} id={`${uid}-est-${j}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="5" height="5" style={{ fill: l.color }} />
                  <line x1="0" y1="0" x2="0" y2="5" className="ds-bars-hatch" />
                </pattern>
              ) : null,
            )}
          </defs>
          <rect className="ds-bars-sel" x={0} y={0} width={col} height={height} style={{ transform: `translateX(${sel * col}px)` }} />
          {Array.from({ length: n }, (_, c) => {
            const cx = (c + 0.5) * col;
            const total = geo.totals[c];
            const g = ghost?.[c];
            return (
              <g key={c} className="ds-bars-col" data-sel={c === sel || undefined}>
                {geo.rects
                  .filter((r) => r.col === c)
                  .map((r) => (
                    <rect
                      key={layers[r.layer].key}
                      x={r.x}
                      y={r.y}
                      width={r.w}
                      height={Math.max(0, r.h - 1)}
                      rx={2}
                      style={{ fill: layers[r.layer].estimate ? `url(#${uid}-est-${r.layer})` : layers[r.layer].color }}
                    />
                  ))}
                {g !== null && g !== undefined && Math.round(g) !== Math.round(values[c].reduce((a, x) => a + x, 0)) ? (
                  <rect className="ds-bars-ghost" x={cx - barW / 2 - 3} y={base - g * k} width={barW + 6} height={g * k} rx={3} />
                ) : null}
                {c === sel || n <= 12 || formatShortTotal ? (
                  <text
                    className={c === sel || n <= 12 ? "ds-bars-total" : "ds-bars-total is-short"}
                    x={cx}
                    y={base - total * k - 7}
                    textAnchor="middle"
                  >
                    {c === sel || n <= 12 ? formatTotal(total) : formatShortTotal!(total)}
                  </text>
                ) : null}
              </g>
            );
          })}
          <line className="ds-bars-base" x1={0} x2={W} y1={base} y2={base} />
        </svg>
        <div className="ds-bars-x" style={{ width: W }}>
          {columns.map((c, i) => (
            <button
              key={i}
              type="button"
              style={{ width: col }}
              aria-pressed={i === sel}
              aria-label={columnLabels[i]}
              onClick={() => onSelect(i)}
            >
              <span>{n > 12 && i % 2 === 1 && i !== sel ? "" : c}</span>
              {footnotes?.[i] ? <small>{footnotes[i]}</small> : null}
            </button>
          ))}
        </div>
      </div>
      <ul className="ds-bars-legend" aria-label="Legenda">
        {layers.map((l, j) =>
          used[j] ? (
            <li key={l.key}>
              <span
                aria-hidden
                className={l.estimate ? "is-estimate" : undefined}
                style={{ "--swatch": l.color } as React.CSSProperties}
              />
              {l.label}
            </li>
          ) : null,
        )}
        {hasGhost && ghostLabel ? (
          <li>
            <span aria-hidden className="is-ghost" />
            {ghostLabel}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
