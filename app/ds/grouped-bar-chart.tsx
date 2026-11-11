"use client";
import { BarChart, XAxis, YAxis, Bar, CartesianGrid } from "recharts";
import { ChartFrame } from "./chart-frame";
import { chartTooltip } from "./chart-tooltip";

/** Uma série: rótulo da legenda e cor (token CSS). */
type Series = { label: string; color: string };
/** Um grupo no eixo X: rótulo e um valor por série, na ordem de `series`. */
type Group = { label: string; values: number[] };

type GroupedBarChartProps = {
  groups: Group[];
  series: Series[];
  height?: number;
  /** Formata o valor no tooltip (toque/hover). */
  fmt?: (value: number) => string | number;
  aria?: string;
  empty?: boolean;
  emptyText?: string;
};

/**
 * Barras verticais agrupadas (ex.: entrou x saiu por mês). Só compõe
 * ChartFrame + recharts; cores vêm do chamador (tokens) e do frame.
 */
export function GroupedBarChart({
  groups,
  series,
  height = 180,
  fmt = (v) => v,
  aria,
  empty,
  emptyText,
}: GroupedBarChartProps) {
  const data = groups.map((g) => ({
    label: g.label,
    ...Object.fromEntries(g.values.map((v, i) => [`s${i}`, v])),
  }));
  return (
    <ChartFrame
      height={height}
      legend={series}
      aria={aria}
      empty={empty}
      emptyText={emptyText}
    >
      {(t) => (
        <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid vertical={false} stroke={t.grid} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: t.axis }}
            tick={{ fontSize: 10, fill: t.label }}
            interval={0}
          />
          <YAxis hide />
          {chartTooltip(t, fmt)}
          {series.map((s, i) => (
            <Bar
              key={i}
              dataKey={`s${i}`}
              name={s.label}
              fill={s.color}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      )}
    </ChartFrame>
  );
}
