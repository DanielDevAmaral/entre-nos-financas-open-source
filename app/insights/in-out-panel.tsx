"use client";
// Entradas e saídas por mês (trimestre, 6 meses, ano) e, na outra visão, as
// saídas por categoria nos mesmos meses.
import { useState } from "react";
import { Panel } from "../ds/panel.tsx";
import { GroupedBarChart } from "../ds/grouped-bar-chart.tsx";
import type { InsightsWire } from "../../src/server/insights.ts";
import { toReais } from "../month/format.ts";
import { ChoiceChips } from "./choice-chips.tsx";
import { CategoryTrendChart } from "./category-trend-chart.tsx";
import { inOutReading, monthsIn, shortMonth, type Money, type MonthRange } from "./model.ts";

const RANGES = [["tri", "Trimestre"], ["sem", "6 meses"], ["ano", "Ano"]] as const;
const VIEWS = [["flow", "Entrou e saiu"], ["category", "Saídas por categoria"]] as const;
type View = (typeof VIEWS)[number][0];

export function InOutPanel({
  data,
  money,
  hidden,
  colorByName,
}: {
  data: InsightsWire;
  money: Money;
  hidden: boolean;
  colorByName: Map<string, number | null>;
}) {
  const [range, setRange] = useState<MonthRange>("ano");
  const [view, setView] = useState<View>("flow");
  const months = monthsIn(data, range);
  return (
    <Panel title="Entradas e saídas" meta={`últimos ${months.length} meses`}>
      <ChoiceChips label="Visão" options={VIEWS} value={view} onChange={setView} />
      <ChoiceChips label="Período" options={RANGES} value={range} onChange={setRange} />
      {view === "category" ? (
        hidden ? (
          <p className="ds-caption">Valores ocultos.</p>
        ) : (
          <CategoryTrendChart key={range} data={data} money={money} range={range} colorByName={colorByName} />
        )
      ) : (
        <>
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
        </>
      )}
    </Panel>
  );
}
