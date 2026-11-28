"use client";
import { useState } from "react";
import type { InsightsWire } from "../../src/server/insights.ts";
import { GroupedBarChart } from "../ds/grouped-bar-chart.tsx";
import { Icon } from "../ds/icon.tsx";
import { InsightCard } from "../ds/insight-card.tsx";
import { Panel } from "../ds/panel.tsx";
import { Stat, Stats } from "../ds/stat.tsx";
import { monthLabel, toReais } from "../month/format.ts";
import { BalancePanel } from "./balance-panel.tsx";
import { ChoiceChips } from "./choice-chips.tsx";
import { buildFlowMonths, buildMonthPace } from "./habits-model.ts";
import { LiveMoney } from "./live-money.tsx";
import { inOutReading, type Money, type MonthRange } from "./model.ts";

const COMPACT = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const compactReais = (v: number) => COMPACT.format(v);

const RANGES = [
  ["tri", "Trimestre"],
  ["sem", "6 meses"],
  ["ano", "Ano"],
] as const;

export function FlowView({
  data,
  hidden,
  money,
}: {
  data: InsightsWire;
  hidden: boolean;
  money: Money;
}) {
  const [range, setRange] = useState<MonthRange>("sem");
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);

  const flow = buildFlowMonths(data, range);
  const pace = !hidden ? buildMonthPace(data) : null;
  const defaultRow =
    [...flow.rows]
      .reverse()
      .find((r) => !r.isCurrent && (r.inCents > 0n || r.outCents > 0n)) ??
    flow.rows[flow.rows.length - 1] ??
    null;
  const activeRow =
    flow.rows.find((r) => r.month === selectedMonthKey) ?? defaultRow;

  return (
    <div className="flex flex-col gap-5">
      {data.summary ? (
        <Stats label="Médias dos meses fechados" columns={3}>
          <Stat
            icon="in"
            tone="ok"
            title="Entra por mês"
            value={
              <LiveMoney cents={BigInt(data.summary.avgIn)} hidden={hidden} />
            }
            caption="Salário e outras entradas"
          />
          <Stat
            icon="out"
            tone="danger"
            title="Sai por mês"
            value={
              <LiveMoney cents={BigInt(data.summary.avgOut)} hidden={hidden} />
            }
            caption="Contas, cartão e dia a dia"
          />
          <Stat
            icon="shield"
            title="Sobra por mês"
            value={
              <LiveMoney
                cents={BigInt(data.summary.keptAvg)}
                hidden={hidden}
              />
            }
            neg={!hidden && BigInt(data.summary.keptAvg) < 0n}
            caption={
              hidden
                ? "Média dos meses fechados"
                : data.summary.keptPct !== null
                  ? BigInt(data.summary.keptAvg) < 0n
                    ? `Saiu ${Math.abs(data.summary.keptPct)}% além do que entrou`
                    : `${data.summary.keptPct}% do que entra fica livre`
                  : "Média dos meses fechados"
            }
          />
        </Stats>
      ) : (
        <p className="m-0 rounded-2xl border border-border bg-surface px-4 py-3.5 text-sm text-muted">
          Os números médios aparecem assim que fechar o primeiro mês completo.
        </p>
      )}

      {pace && (
        <InsightCard
          variant="card"
          icon={
            <Icon
              name={pace.diffVsAvgCents > 0n ? "alert" : "check"}
              size={16}
            />
          }
          tone={
            pace.diffVsAvgCents > 15000n
              ? "warn"
              : pace.diffVsAvgCents < -15000n
                ? "ok"
                : "neutral"
          }
          eyebrow={`Ritmo até o dia ${pace.elapsedDays}`}
          title={`Você já gastou ${money(pace.spentSoFarCents)} — nesse passo, o mês tende a fechar perto de ${money(pace.projectedTotalCents)}.`}
          detail={
            pace.diffVsAvgCents > 0n
              ? `${money(pace.diffVsAvgCents)} (${pace.pctVsAvg}%) acima da sua média de ${money(pace.avgOutCents)}.`
              : pace.diffVsAvgCents < 0n
                ? `${money(-pace.diffVsAvgCents)} (${Math.abs(pace.pctVsAvg)}%) abaixo da sua média de ${money(pace.avgOutCents)}.`
                : "Exatamente em linha com a sua média mensal."
          }
        />
      )}

      <Panel
        title="Entradas e saídas"
        meta={`últimos ${flow.rows.length} meses`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">
            Toque em um mês abaixo do gráfico para ver o fechamento
          </span>
          <ChoiceChips
            label="Período"
            options={RANGES}
            value={range}
            onChange={setRange}
          />
        </div>

        <GroupedBarChart
          aria="Entradas e saídas por mês"
          animate
          groups={flow.rows.map((m) => ({
            label: m.short,
            values: [toReais(String(m.inCents)), toReais(String(m.outCents))],
          }))}
          series={[
            { label: "Entrou", color: "var(--ui-success)" },
            { label: "Saiu", color: "var(--family-cat-6)" },
          ]}
          empty={hidden}
          emptyText="Valores ocultos."
          fmt={(v) => money(BigInt(Math.round(v * 100)))}
          yFmt={compactReais}
        />

        {!hidden && flow.rows.length > 0 && (
          <div className="flex flex-col gap-3">
            <div
              role="group"
              aria-label="Escolher mês para detalhar"
              className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
            >
              {flow.rows.map((row) => {
                const selected = activeRow?.month === row.month;
                return (
                  <button
                    key={row.month}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setSelectedMonthKey(row.month)}
                    className={`ui-reset-btn shrink-0 cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      selected
                        ? "border-accent/25 bg-accent-soft font-semibold text-accent-ink"
                        : "border-border bg-surface-2/50 font-medium text-muted hover:bg-surface-2 hover:text-ink"
                    }`}
                  >
                    {row.short}
                    {row.isCurrent ? " · parcial" : ""}
                  </button>
                );
              })}
            </div>

            {activeRow && (
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-surface-2/40 p-3.5 sm:grid-cols-4">
                <div>
                  <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
                    {monthLabel(activeRow.month)}
                  </span>
                  <span className="mt-0.5 block text-xs font-medium text-ink-2">
                    {activeRow.isCurrent ? "Mês em andamento" : "Mês fechado"}
                  </span>
                </div>
                <div>
                  <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
                    Entrou
                  </span>
                  <span className="mt-0.5 block font-numeric text-sm font-semibold tabular-nums text-ok">
                    {money(activeRow.inCents)}
                  </span>
                </div>
                <div>
                  <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
                    Saiu
                  </span>
                  <span className="mt-0.5 block font-numeric text-sm font-semibold tabular-nums text-ink">
                    {money(activeRow.outCents)}
                  </span>
                </div>
                <div>
                  <span className="block text-[0.6875rem] uppercase tracking-wide text-muted">
                    {activeRow.keptCents >= 0n ? "Sobrou" : "Faltou"}
                  </span>
                  <span
                    className={`mt-0.5 block font-numeric text-sm font-semibold tabular-nums ${
                      activeRow.keptCents < 0n ? "text-danger" : "text-ok"
                    }`}
                  >
                    {money(
                      activeRow.keptCents >= 0n
                        ? activeRow.keptCents
                        : -activeRow.keptCents,
                    )}
                    {activeRow.keptPct !== null
                      ? ` (${activeRow.keptPct}%)`
                      : ""}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        <p className="m-0 text-[0.875rem] leading-relaxed text-ink-2">
          <strong className="font-semibold text-ink">
            {inOutReading(data, range)}
          </strong>
          {!hidden && flow.closedCount > 0 && flow.bestMonth && (
            <>
              {" "}
              Sobrou em {flow.positiveCount} de {flow.closedCount} meses
              fechados · Melhor: {flow.bestMonth.short} (
              {money(flow.bestMonth.keptCents)}).
            </>
          )}
        </p>
      </Panel>

      <BalancePanel data={data} money={money} hidden={hidden} />
    </div>
  );
}
