"use client";
// Investimentos em formato compacto (GET investments).
import { Panel } from "../ds/panel.tsx";
import { RowList } from "../ds/row-list.tsx";
import { brDate } from "../../src/domain/format.ts";
import { CategoryIcon } from "../family-categories.tsx";
import { monthTitle } from "../lib/dates.ts";
import type { Investments } from "../hooks/use-copilot.ts";
import type { Money } from "./money.ts";

export function InvestmentsPanel({ data, money }: { data: Investments | null; money: Money }) {
  if (!data) return null;
  const positions = data.positions.filter((p) => p.currency === "BRL");
  if (!positions.length) return null;
  const findFlow = (kind: "investment_buy" | "investment_sell") =>
    BigInt(data.movements.find((m) => m.currency === "BRL" && m.kind === kind)?.amount_cents ?? "0");
  const known = positions
    .map((p) => p.observed_cents ?? p.calculated_cents)
    .filter((v): v is string => v !== null);
  const total = known.reduce((acc, v) => acc + BigInt(v), 0n);
  return (
    <Panel
      title="Investimentos"
      meta={known.length > 0 ? "Saldo das posições · " + money(total) : `${positions.length} posições`}
    >
      <RowList
        rows={positions.map((p) => {
          const value = p.observed_cents ?? p.calculated_cents;
          return {
            icon: <CategoryIcon name="Rendimentos" />,
            tone: "accent",
            title: p.name,
            sub: p.observed_date
              ? `extrato de ${brDate(p.observed_date)}`
              : value !== null
                ? "calculado pelos lançamentos"
                : "saldo a completar",
            trail: value !== null ? money(BigInt(value)) : undefined,
          };
        })}
      />
      <div className="mt-3 border-t border-border pt-3">
        <p className="ds-caption">Movimentações em {monthTitle(data.month)}</p>
        <RowList rows={[
          { title: "Aportes", trail: money(findFlow("investment_buy")) },
          { title: "Resgates", trail: money(findFlow("investment_sell")) },
        ]} />
      </div>
    </Panel>
  );
}
