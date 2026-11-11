"use client";
// Entradas e saídas por mês (trimestre, 6 meses, ano).
import { useState } from "react";
import { Panel } from "../ds/panel.tsx";
import { GroupedBarChart } from "../ds/grouped-bar-chart.tsx";
import type { InsightsWire } from "../../src/server/insights.ts";
import { toReais } from "../month/format.ts";
import { ChoiceChips } from "./choice-chips.tsx";
import { inOutReading, monthsIn, shortMonth, type Money, type MonthRange } from "./model.ts";

const RANGES = [["tri", "Trimestre"], ["sem", "6 meses"], ["ano", "Ano"]] as const;

export function InOutPanel({
  data,
  money,
  hidden,
}: {
  data: InsightsWire;
  money: Money;
  hidden: boolean;
}) {
  const [range, setRange] = useState<MonthRange>("ano");
  const months = monthsIn(data, range);
  return (
    <Panel title="Entradas e saídas" meta={`últimos ${months.length} meses`}>
      <ChoiceChips label="Período" options={RANGES} value={range} onChange={setRange} />
      <GroupedBarChart
        aria="Entradas e saídas por mês"
        groups={months.map((m) => ({ label: shortMonth(m.month), values: [toReais(m.in), toReais(m.out)] }))}
        series={[
          { label: "Entrou", color: "var(--family-success)" },
          { label: "Saiu", color: "var(--family-cat-6)" },
        ]}
        empty={hidden}
        emptyText="Valores ocultos."
        fmt={(v) => money(BigInt(Math.round(v * 100)))}
      />
      <p className="ds-caption">
        <b>{inOutReading(data, range)}</b>
      </p>
    </Panel>
  );
}
