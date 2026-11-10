"use client";
import { BarChart, XAxis, YAxis, Bar, Cell } from "recharts";
import { ChartFrame } from "./chart-frame";

/** Item comparado. color é opcional (dado do chamador); senão usa o accent. */
type CompareItem = { label: string; value: number; color?: string };

type CompareBarChartProps = {
  items: CompareItem[];
  /** Limite superior do eixo (default: maior valor dos dados). */
  max?: number;
  /** Formata o rótulo à direita da barra. */
  fmt?: (value: number | string) => string | number;
  height?: number;
  aria?: string;
  empty?: boolean;
  emptyText?: string;
};

/**
 * Barras horizontais rotuladas para comparar grandezas (A vs B). Cada item pode
 * trazer a própria cor (dado), com fallback no accent do tema. O trilho de
 * fundo e o label à direita usam os tokens lidos pelo ChartFrame.
 */
export function CompareBarChart({
  items,
  max,
  fmt = (v) => v,
  height,
  aria,
  empty,
  emptyText,
}: CompareBarChartProps) {
  return (
    <ChartFrame
      height={height ?? items.length * 42 + 10}
      aria={aria}
      empty={empty}
      emptyText={emptyText}
    >
      {(t) => (
        <BarChart
          data={items}
          layout="vertical"
          margin={{ top: 0, right: 56, left: 0, bottom: 0 }}
          barCategoryGap={10}
        >
          <XAxis type="number" hide domain={[0, max ?? "dataMax"]} />
          <YAxis
            type="category"
            dataKey="label"
            width={92}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: t.label }}
          />
          <Bar
            dataKey="value"
            radius={[0, 5, 5, 0]}
            isAnimationActive={false}
            background={{ fill: t.track, radius: 5 }}
            label={{
              position: "right",
              fontSize: 11,
              fill: t.label,
              // recharts tipa o formatter como RenderableText→RenderableText.
              // Em eixo categoria o label pode não ser número; só aplicamos o
              // fmt numérico quando a coerção é finita, senão devolvemos o texto.
              formatter: (label) => {
                const n = typeof label === "number" ? label : Number(label);
                return Number.isFinite(n) ? fmt(n) : String(label ?? "");
              },
            }}
          >
            {items.map((it, i) => (
              <Cell key={i} fill={it.color || t.accent} />
            ))}
          </Bar>
        </BarChart>
      )}
    </ChartFrame>
  );
}
