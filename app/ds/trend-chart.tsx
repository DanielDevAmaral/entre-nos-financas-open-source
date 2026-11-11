"use client";
import {
  ComposedChart,
  CartesianGrid,
  XAxis,
  YAxis,
  Area,
  Line,
  ReferenceLine,
  ReferenceDot,
} from "recharts";
import { ChartFrame, type LegendItem } from "./chart-frame";
import { splitSeriesAt } from "./chart-data";

/** Ponto da série. x é o rótulo do eixo, v o valor. */
type TrendPoint = { x: string | number; v: number };

type TrendChartProps = {
  data: TrendPoint[];
  /** Valor de x onde a série vira projeção (tracejado). Default: último ponto. */
  splitAt?: string | number;
  /** Faixa-limite horizontal (ex.: margem/orçamento). */
  threshold?: { value: number; label?: string };
  /** Ponto destacado (ex.: hoje). */
  point?: { x: string | number; v: number; label?: string };
  /** Linhas verticais de marcação. */
  markers?: Array<{ x: string | number; label?: string }>;
  height?: number;
  aria?: string;
  empty?: boolean;
  emptyText?: string;
  /** Legenda própria (ex.: série só realizada). Ausente: realizado + projeção. */
  legend?: LegendItem[];
};

/**
 * Série temporal com trecho realizado (sólido + área) e projeção (tracejado),
 * dividida em splitAt. Pode ter faixa-limite, ponto destacado e marcadores.
 * Só compõe ChartFrame + recharts; as cores vêm dos tokens do frame.
 */
export function TrendChart({
  data,
  splitAt,
  threshold,
  point,
  markers = [],
  height = 160,
  aria,
  empty,
  emptyText,
  legend: custom,
}: TrendChartProps) {
  // sólido até o split, tracejado a partir do split (sobrepõem no ponto do split
  // para a linha não quebrar). null fora da faixa → connectNulls ignora.
  const merged = splitSeriesAt(data, splitAt);

  const legend: LegendItem[] = custom ?? [
    { label: "realizado", color: "var(--family-accent)" },
    { label: "projeção", color: "var(--family-accent)", dash: true },
  ];
  if (threshold && !custom)
    legend.push({
      label: threshold.label || "margem",
      color: "var(--family-danger)",
      dash: true,
    });

  return (
    <ChartFrame
      height={height}
      legend={legend}
      aria={aria}
      empty={empty}
      emptyText={emptyText}
    >
      {(t) => (
        <ComposedChart
          data={merged}
          margin={{ top: 10, right: 8, left: 8, bottom: 2 }}
        >
          <CartesianGrid vertical={false} stroke={t.grid} />
          <XAxis
            dataKey="x"
            tickLine={false}
            axisLine={{ stroke: t.axis }}
            tick={{ fontSize: 10, fill: t.label }}
            interval="preserveStartEnd"
            minTickGap={40}
          />
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Area
            type="monotone"
            dataKey="vs"
            stroke="none"
            fill={t.accent}
            fillOpacity={0.14}
            connectNulls
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="vs"
            stroke={t.accent}
            strokeWidth={2.5}
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="vd"
            stroke={t.accent}
            strokeWidth={2}
            strokeDasharray="4 4"
            dot={false}
            connectNulls
            isAnimationActive={false}
          />
          {threshold ? (
            <ReferenceLine
              y={threshold.value}
              stroke={t.danger}
              strokeDasharray="2 3"
            />
          ) : null}
          {point ? (
            <ReferenceDot
              x={point.x}
              y={point.v}
              r={4}
              fill={t.surface}
              stroke={t.danger}
              strokeWidth={2.5}
            />
          ) : null}
          {markers.map((m, i) => (
            <ReferenceLine key={i} x={m.x} stroke={t.axis} />
          ))}
        </ComposedChart>
      )}
    </ChartFrame>
  );
}
