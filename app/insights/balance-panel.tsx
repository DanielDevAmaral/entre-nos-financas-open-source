"use client";
// Saldo das contas correntes no fim de cada dia (30, 90 dias, ano).
import { useState } from "react";
import type { InsightsWire } from "../../src/server/insights.ts";
import { Panel } from "../ds/panel.tsx";
import { TrendChart } from "../ds/trend-chart.tsx";
import { ddmm, toReais } from "../month/format.ts";
import { ChoiceChips } from "./choice-chips.tsx";
import { buildBalanceSummary } from "./habits-model.ts";
import {
  balanceIn,
  balanceReading,
  type BalanceRange,
  type Money,
} from "./model.ts";

const RANGES = [
  ["d30", "30 dias"],
  ["d90", "90 dias"],
  ["ano", "Ano"],
] as const;

export function BalancePanel({
  data,
  money,
  hidden,
}: {
  data: InsightsWire;
  money: Money;
  hidden: boolean;
}) {
  const [range, setRange] = useState<BalanceRange>("d90");
  const points = balanceIn(data, range);
  const summary = !hidden ? buildBalanceSummary(points) : null;

  return (
    <Panel title="Saldo ao longo do tempo" meta="contas no fim de cada dia">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChoiceChips
          label="Período"
          options={RANGES}
          value={range}
          onChange={setRange}
        />
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface-2/50 px-3 py-2">
            <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
              Saldo em {ddmm(summary.latest.day)}
            </span>
            <span className="mt-0.5 block font-numeric text-sm font-semibold tabular-nums text-ink">
              {money(summary.latest.cents)}
            </span>
          </div>
          <div className="rounded-xl border border-border bg-surface-2/50 px-3 py-2">
            <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
              Menor no período ({ddmm(summary.lowest.day)})
            </span>
            <span
              className={`mt-0.5 block font-numeric text-sm font-semibold tabular-nums ${
                summary.lowest.cents < 0n ? "text-danger" : "text-ink"
              }`}
            >
              {money(summary.lowest.cents)}
            </span>
          </div>
          <div className="rounded-xl border border-border bg-surface-2/50 px-3 py-2">
            <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
              Variação no período
            </span>
            <span
              className={`mt-0.5 block font-numeric text-sm font-semibold tabular-nums ${
                summary.deltaCents < 0n ? "text-danger" : "text-ok"
              }`}
            >
              {summary.deltaCents >= 0n
                ? `+${money(summary.deltaCents)}`
                : `-${money(-summary.deltaCents)}`}
            </span>
          </div>
        </div>
      )}

      <TrendChart
        aria="Saldo das contas no fim de cada dia"
        animate
        data={points.map((p) => ({ x: ddmm(p.day), v: toReais(p.cents) }))}
        legend={[{ label: "saldo", color: "var(--ui-accent)" }]}
        fmt={hidden ? undefined : (v) => money(BigInt(Math.round(v * 100)))}
        height={170}
        empty={hidden || points.length < 2}
        emptyText={
          hidden
            ? "Valores ocultos."
            : "Informe o saldo inicial das contas para ver a linha."
        }
      />
      {!hidden && points.length > 1 && (
        <p className="m-0 text-[0.875rem] leading-relaxed text-ink-2">
          <strong className="font-semibold text-ink">
            {balanceReading(points, money)}
          </strong>{" "}
          Pelos lançamentos registrados.
        </p>
      )}
    </Panel>
  );
}
