"use client";
// Tela "Mês" NOVA e ISOLADA: vitrine funcional da aba Mês montada só com os
// primitivos do DS (app/ds) + CategoryIcon + formatted. NÃO plugada em
// produção, NÃO toca family.tsx. Reproduz a ESTRUTURA do protótipo final
// (work/prototipos-mes/refino-v2/final.html): toggle de mês, herói "disponível
// nesta semana", callout de risco, lista de compromissos e um gráfico de
// composição — tudo com os componentes do design system. A lógica (análise do
// mês, decisão projeção-vs-plano, construção de linhas/segmentos) mora em
// app/month/ (Etapa 1): este componente só chama buildMonthModel e renderiza.
import type { ReactNode } from "react";
import type { Currency } from "../src/domain/finance.ts";
import type { MonthlyItem } from "../src/server/routine.ts";
import { formatted } from "../src/domain/format.ts";
import { Stepper } from "./ds/stepper.tsx";
import { StatBanner } from "./ds/stat-banner.tsx";
import { StatusChip } from "./ds/status-chip.tsx";
import { Callout } from "./ds/callout.tsx";
import { Panel } from "./ds/panel.tsx";
import { RowList } from "./ds/row-list.tsx";
import { BreakdownBar } from "./ds/breakdown-bar.tsx";
import { SegmentedBar } from "./ds/segmented-bar.tsx";
import { AvatarCluster } from "./ds/avatar-cluster.tsx";
import { CountUp } from "./ds/count-up.tsx";
import { TrendChart } from "./ds/trend-chart.tsx";
import type { ProjectionMode, ProjectionView } from "./projection-view.ts";
import { monthLabel, toReais } from "./month/format.ts";
import { buildMonthModel, type Category } from "./month/model.ts";
import { CategoryIcon } from "./family-categories.tsx";

const categoryIconFor = (name: string) => <CategoryIcon name={name} />;

type MonthScreenProps = {
  items: MonthlyItem[];
  categories: Category[];
  month: string;
  currency: Currency;
  onMoveMonth: (month: string) => void;
  /** Saldo total das contas em centavos (string), para o bloco "Caminho do
   *  saldo". Opcional: ausente/null mostra o placeholder honesto (sem inventar
   *  projeção). */
  balanceCents?: string | null;
  /** Projeção de caixa (motor F0 via F1). Quando presente, o herói, "Seu mês"
   *  e "O que vem" saem da projeção real — é a fonte fiel ao protótipo final.
   *  Ausente: a tela usa o modelo de itens (fallback até o F1 ligar a rota). */
  projection?: ProjectionView | null;
  /** Modo da projeção do mês pedido. Default 'current'. closed usa o modelo
   *  de itens (sem projeção); unavailable mostra só um aviso. */
  mode?: ProjectionMode;
  /** Palavra de estado vinda do servidor; quando presente, vira a legenda do
   *  seletor de mês. */
  statusWord?: string;
};

// Número do herói/banner subindo de 0 até o valor (CountUp é number puro, sem
// domínio): convertemos os centavos-string pra reais só pra animar e voltamos
// a formatted() em cada quadro, que é quem sabe moeda/sinal. O valor FINAL
// renderizado continua vindo de formatted() sobre os centavos exatos — o
// number só passa pelos quadros intermediários da subida.
function countUpMoney(cents: string, currency: Currency): ReactNode {
  return (
    <CountUp
      value={toReais(cents)}
      format={(v) => formatted(BigInt(Math.round(v * 100)).toString(), currency)}
    />
  );
}

export function MonthScreen({
  items,
  categories,
  month,
  currency,
  onMoveMonth,
  balanceCents,
  projection,
  mode = "current",
  statusWord,
}: MonthScreenProps) {
  const model = buildMonthModel({
    items,
    categories,
    month,
    currency,
    balanceCents,
    projection,
    mode,
    iconFor: categoryIconFor,
  });
  const { show, hero, balancePath } = model;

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
    <div className="ds-list ds-stagger">
      <div className="ds-greet">
        <p className="ds-greet-hello">Oi, Aléxia e Alline 👋</p>
        <AvatarCluster
          people={[
            { initial: "A", color: "var(--family-cat-6)" },
            { initial: "A", color: "var(--family-cat-4)" },
          ]}
        />
      </div>

      <Stepper
        label={monthLabel(month)}
        caption={statusWord ?? model.defaultStepperCaption}
        prevLabel="Mês anterior"
        nextLabel="Próximo mês"
        onPrev={() => onMoveMonth(model.prevMonth)}
        onNext={() => onMoveMonth(model.nextMonth)}
      />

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

      {model.compositionSegments.length > 0 ? (
        <Panel title="Composição das saídas" meta="por categoria">
          <BreakdownBar
            showPercent
            segments={model.compositionSegments}
            aria="composição das saídas planejadas por categoria"
          />
        </Panel>
      ) : null}

      {show.upcoming ? (
        <Panel title="Vem aí" meta="em aberto">
          {model.upcomingRows.length > 0 ? (
            <RowList rows={model.upcomingRows} />
          ) : (
            <p className="ds-caption">Nada em aberto neste mês.</p>
          )}
        </Panel>
      ) : null}

      {show.gaps && model.pendingRows.length > 0 ? (
        <Panel title="Precisa de você" meta="por prioridade">
          <RowList rows={model.pendingRows} />
        </Panel>
      ) : null}

      {show.path ? (
        <Panel title="Caminho do saldo" meta={balancePath.meta}>
          {balancePath.startBanner ? (
            <StatBanner
              eyebrow="Nas contas agora"
              value={countUpMoney(balancePath.startBanner.cents, currency)}
              neg={balancePath.startBanner.neg}
              caption={balancePath.startBanner.caption}
            />
          ) : null}
          {balancePath.chart ? (
            <TrendChart
              data={balancePath.chart.path}
              splitAt={balancePath.chart.splitAt}
              threshold={{ value: 0, label: "zero" }}
              point={balancePath.chart.point}
              aria="saldo previsto dia a dia até o próximo salário"
              empty={balancePath.chart.empty}
              emptyText="Sem movimentos previstos no período."
            />
          ) : balancePath.placeholder ? (
            <p className="ds-caption">
              Informe o saldo da conta para a gente projetar o caminho.
            </p>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
