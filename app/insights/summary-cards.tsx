"use client";
// Os quatro números do topo: quanto entra, quanto sai, quanto sobra e o
// melhor mês (médias dos meses fechados).
import { StatBanner } from "../ds/stat-banner.tsx";
import type { InsightsWire } from "../../src/server/insights.ts";
import { shortMonth, type Money } from "./model.ts";

export function SummaryCards({ data, money }: { data: InsightsWire; money: Money }) {
  const s = data.summary;
  if (!s) return <p className="ds-caption">Ainda não há um mês fechado com lançamentos para comparar.</p>;
  return (
    <div className="ins-grid">
      <StatBanner eyebrow="Entra por mês" value={money(BigInt(s.avgIn))} caption="Média dos meses fechados" />
      <StatBanner eyebrow="Sai por mês" value={money(BigInt(s.avgOut))} caption="Contas, cartão e dia a dia" />
      <StatBanner
        eyebrow="Sobra por mês"
        value={s.keptPct === null ? "—" : `${s.keptPct}%`}
        neg={BigInt(s.keptAvg) < 0n}
        caption={`${money(BigInt(s.keptAvg))} em média`}
      />
      <StatBanner
        eyebrow="Melhor mês"
        value={shortMonth(s.best.month)}
        caption={`${money(BigInt(s.best.kept))} sobraram`}
      />
    </div>
  );
}
