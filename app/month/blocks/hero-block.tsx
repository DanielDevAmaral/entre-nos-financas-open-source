"use client";
// Bloco FIXO do topo da tela Mês (não entra no HomeBlocks reordenável da
// Etapa 4): aviso "Ainda sem previsão" + o herói (StatBanner inverted com o
// expand "Como chegamos nesse valor") + os avisos de risco/dado faltando.
// Extraído de month-screen.tsx (Etapa 2).
import type { ReactNode } from "react";
import { Panel } from "../../ds/panel.tsx";
import { StatBanner } from "../../ds/stat-banner.tsx";
import { StatusChip } from "../../ds/status-chip.tsx";
import { Callout } from "../../ds/callout.tsx";
import { RowList } from "../../ds/row-list.tsx";
import { SegmentedBar } from "../../ds/segmented-bar.tsx";
import type { MonthBlockProps } from "./types.ts";
import { countUpMoney } from "./money.tsx";

export function HeroBlock({ model, currency }: MonthBlockProps) {
  const { show, hero } = model;
  const heroValue: ReactNode =
    hero.valueCents !== null ? countUpMoney(hero.valueCents, currency) : hero.valueText;
  const heroReason = hero.reason ? (
    <p className="ds-caption">
      <strong>{hero.reason.prefix}</strong> {hero.reason.sentence}
      {hero.reason.extraCount > 0
        ? ` E mais ${hero.reason.extraCount} ${hero.reason.extraCount === 1 ? "ponto" : "pontos"} em Precisa de você.`
        : null}
    </p>
  ) : null;
  // Breakdown "Seu mês": mora dentro do herói (expand do StatBanner) — é a
  // explicação de como chegamos no número, não um painel à parte.
  const flowBreakdown: ReactNode | null = model.breakdown ? (
    <>
      <div className="ds-stat-expand-h">
        <span>Seu mês</span>
        <span className="ds-panel-meta">{model.breakdown.metaLabel}</span>
      </div>
      <SegmentedBar segments={model.breakdown.segments} aria={model.breakdown.aria} />
      <RowList rows={model.breakdown.rows} bordered={false} />
    </>
  ) : null;
  const heroExpand = flowBreakdown
    ? { label: "Como chegamos nesse valor", content: flowBreakdown }
    : undefined;
  return (
    <>
      {show.notice ? (
        <Panel title="Ainda sem previsão">
          <p className="ds-caption">
            Sem projeção para este mês ainda. A previsão vale para o mês atual e o próximo.
          </p>
        </Panel>
      ) : null}
      {show.banner ? (
        <>
          <StatBanner
            inverted
            eyebrow={hero.eyebrow}
            value={heroValue}
            title={hero.title}
            neg={hero.neg}
            caption={hero.caption}
            trailing={<StatusChip tone={hero.tone} label={hero.toneLabel} />}
            expand={heroExpand}
          >
            {heroReason}
          </StatBanner>
          {model.riskAlert ? (
            <Callout tone="danger" icon="!" title={model.riskAlert.title} meta={model.riskAlert.meta}>
              {model.riskAlert.body}
            </Callout>
          ) : null}
          {model.unknownAlert ? (
            <Callout tone="warn" icon="?" title={model.unknownAlert.title} meta={model.unknownAlert.meta}>
              {model.unknownAlert.body}
            </Callout>
          ) : null}
        </>
      ) : null}
    </>
  );
}
