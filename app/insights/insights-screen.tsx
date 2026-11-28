"use client";
// Hábitos: escolha inicial do que explorar (O que chama atenção / Para onde vai o
// dinheiro / Quando e como você gasta / Quanto entra, sai e sobra / Investimentos)
// com sub-telas interativas e insights reais.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { InsightsWire } from "../../src/server/insights.ts";
import { handToJudite } from "../chat/handoff.ts";
import { InvestmentsPanel } from "../copilot/investments-panel.tsx";
import { moneyOf } from "../copilot/money.ts";
import { Button } from "../ds/button.tsx";
import { Icon } from "../ds/icon.tsx";
import { SplitMeter, type SplitMeterSegment } from "../ds/split-meter.tsx";
import { TopicHub, type TopicHubItem } from "../ds/topic-hub.tsx";
import { useInsights } from "../hooks/use-insights.ts";
import { useInvestments } from "../hooks/use-investments.ts";
import { monthTitle } from "../lib/dates.ts";
import type { Category } from "../month/model.ts";
import { DiscoveriesView } from "./discoveries-view.tsx";
import { FlowView } from "./flow-view.tsx";
import {
  buildHabitDiscoveries,
  buildWeekdayProfile,
  type HabitView,
} from "./habits-model.ts";
import { anchorCopy, fixedReading, type Money } from "./model.ts";
import { RhythmView } from "./rhythm-view.tsx";
import { WhereView } from "./where-view.tsx";

const VALID_VIEWS = new Set<HabitView>([
  "insights",
  "where",
  "rhythm",
  "flow",
  "investments",
]);

const INVESTMENT_COLORS = [
  "var(--family-cat-4)",
  "var(--family-cat-2)",
  "var(--family-cat-6)",
  "var(--family-cat-8)",
  "var(--family-cat-1)",
] as const;

export function InsightsScreen({
  month,
  hidden,
  categories,
}: {
  month: string;
  hidden: boolean;
  categories: Category[];
}) {
  const router = useRouter();
  const [view, setView] = useState<HabitView | null>(null);
  const { data, error, reload, refreshing, updatedAt } = useInsights(month);
  const investments = useInvestments(month);
  const brlPositions = (investments?.positions ?? []).filter(
    (p) => p.currency === "BRL",
  );
  const hasInvestments = brlPositions.length > 0;
  const money = useMemo(() => moneyOf(hidden), [hidden]);
  const colorByName = useMemo(
    () => new Map(categories.map((c) => [c.name, c.colorIndex ?? null])),
    [categories],
  );

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get(
      "ver",
    ) as HabitView | null;
    if (raw && VALID_VIEWS.has(raw)) setView(raw);
  }, []);

  const pickView = useCallback((next: HabitView | null) => {
    setView(next);
    const url = new URL(window.location.href);
    if (next === null) url.searchParams.delete("ver");
    else url.searchParams.set("ver", next);
    history.replaceState(history.state, "", url);
    window.scrollTo({ top: 0 });
  }, []);

  const askJudite = useCallback(
    (prompt: string) => {
      handToJudite(prompt);
      router.push("/judite");
    },
    [router],
  );

  const fixedSplit = useMemo(
    () => (data ? buildFixedSplit(data, hidden, money) : null),
    [data, hidden, money],
  );
  const discoveries = useMemo(
    () => (data && !hidden ? buildHabitDiscoveries(data, money) : []),
    [data, hidden, money],
  );
  const weekdayProfile = useMemo(
    () => (data ? buildWeekdayProfile(data) : null),
    [data],
  );

  const investmentSummary = useMemo(() => {
    const withValue = brlPositions
      .map((p) => ({
        name: p.name,
        cents: BigInt(p.observed_cents ?? p.calculated_cents ?? "0"),
        hasValue: (p.observed_cents ?? p.calculated_cents) !== null,
      }))
      .filter((p) => p.hasValue && p.cents > 0n);
    const total = withValue.reduce((acc, p) => acc + p.cents, 0n);
    return { withValue, total };
  }, [brlPositions]);

  const hubItems: TopicHubItem<HabitView>[] = useMemo(() => {
    if (!data || !weekdayProfile) return [];

    const potentialMonthly = discoveries.reduce(
      (acc, d) => acc + (d.savingsMonthlyCents ?? 0n),
      0n,
    );
    const insightsMeta = hidden
      ? "Valores ocultos"
      : discoveries.length > 0
        ? potentialMonthly > 0n
          ? `${discoveries.length} ${discoveries.length === 1 ? "descoberta" : "descobertas"} · até ${money(potentialMonthly)}/mês`
          : `${discoveries.length} ${discoveries.length === 1 ? "descoberta pronta" : "descobertas prontas"}`
        : "Tudo dentro do ritmo";

    const everydayCents = BigInt(data.fixed.everyday);
    const fixedCents = BigInt(data.fixed.fixed);
    const splitTotal =
      (everydayCents > 0n ? everydayCents : 0n) +
      (fixedCents > 0n ? fixedCents : 0n);
    const topCategory = data.categories.month[0];
    const whereMeta = hidden
      ? "Valores ocultos"
      : splitTotal > 0n && everydayCents > 0n
        ? `Dia a dia: ${money(everydayCents)} (${Number((everydayCents * 100n) / splitTotal)}%)`
        : topCategory
          ? `Maior: ${topCategory.name} (${money(BigInt(topCategory.cents))})`
          : data.places.quarter.length > 0
            ? `${data.places.quarter.length} lugares nos últimos 3 meses`
            : anchorCopy(data).meta;

    const rhythmMeta = hidden
      ? "Valores ocultos"
      : weekdayProfile.elapsedDays > 0
        ? weekdayProfile.heaviestWeekday
          ? `${weekdayProfile.zeroSpendDays} dias sem gastar · pesa mais: ${weekdayProfile.heaviestWeekday.shortLabel}`
          : `${weekdayProfile.zeroSpendDays} dias sem gastar · semana equilibrada`
        : "Sem saídas neste período";

    const flowMeta = hidden
      ? "Valores ocultos"
      : data.summary
        ? `${BigInt(data.summary.keptAvg) >= 0n ? "Sobra média" : "Diferença média"}: ${money(BigInt(data.summary.keptAvg))}/mês${data.summary.keptPct !== null ? ` (${data.summary.keptPct}%)` : ""}`
        : "Aguardando 1º mês fechado";

    const items: TopicHubItem<HabitView>[] = [
      {
        id: "insights",
        tone: "accent",
        icon: <Icon name="sparkle" size={18} />,
        eyebrow: "Descobertas",
        title: "O que chama atenção",
        description:
          "Ritmo do mês, gastos que subiram, pequenas compras frequentes e simulador de economia.",
        meta: insightsMeta,
      },
      {
        id: "where",
        tone: "warn",
        icon: <Icon name="layers" size={18} />,
        eyebrow: "Categorias e lugares",
        title: "Para onde vai o dinheiro",
        description:
          "Contas fixas vs. dia a dia, compras dentro de cada categoria e onde você mais compra.",
        meta: whereMeta,
      },
      {
        id: "rhythm",
        tone: "neutral",
        icon: <Icon name="calendar" size={18} />,
        eyebrow: "Rotina e evolução",
        title: "Quando e como você gasta",
        description:
          "Calendário interativo do mês, fins de semana vs. dias úteis e evolução mensal.",
        meta: rhythmMeta,
      },
      {
        id: "flow",
        tone: "ok",
        icon: <Icon name="in" size={18} />,
        eyebrow: "Fluxo e saldo",
        title: "Quanto entra, sai e sobra",
        description:
          "Projeção de fechamento do mês, comparação mensal e saldo das contas ao longo do tempo.",
        meta: flowMeta,
      },
    ];

    if (hasInvestments) {
      items.push({
        id: "investments",
        tone: "neutral",
        icon: <Icon name="bank" size={18} />,
        eyebrow: "Patrimônio",
        title: "Investimentos",
        description: "Posições acompanhadas em reais e último saldo registrado.",
        meta: hidden
          ? "Valores ocultos"
          : investmentSummary.total > 0n
            ? `${money(investmentSummary.total)} em ${brlPositions.length} ${brlPositions.length === 1 ? "posição" : "posições"}`
            : `${brlPositions.length} ${brlPositions.length === 1 ? "posição" : "posições"}`,
      });
    }

    return items;
  }, [
    data,
    weekdayProfile,
    discoveries,
    hidden,
    money,
    hasInvestments,
    investmentSummary.total,
    brlPositions.length,
  ]);

  const statusPill = data ? (
    <p
      className="m-0 inline-flex items-center gap-2 text-[0.75rem] font-medium text-ink-2"
      role="status"
      data-busy={refreshing || undefined}
    >
      <span
        className={`size-2 rounded-full ${refreshing ? "animate-pulse bg-accent" : "bg-ok"}`}
        aria-hidden="true"
      />
      {refreshing ? "atualizando…" : freshLabel(data, month, updatedAt)}
    </p>
  ) : null;

  return (
    <div className="flex flex-col gap-5">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/25 bg-danger-bg px-4 py-3 text-[0.875rem] text-danger"
        >
          <span>{error}</span>
          <Button variant="quiet" size="sm" onClick={() => void reload()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {!data && !error && (
        <div
          role="status"
          aria-label="Carregando seus hábitos"
          className="flex flex-col gap-5"
        >
          <span className="sr-only">Carregando seus hábitos…</span>
          <div className="h-5 w-40 animate-pulse rounded-md bg-surface-2 motion-reduce:animate-none" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="h-[168px] animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none" />
            <div className="h-[168px] animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none" />
            <div className="h-[168px] animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none" />
            <div className="h-[168px] animate-pulse rounded-2xl border border-border bg-surface motion-reduce:animate-none" />
          </div>
        </div>
      )}

      {data && fixedSplit && (
        <TopicHub
          items={hubItems}
          selected={view}
          onSelect={pickView}
          promptTitle="Por onde começar?"
          aside={statusPill}
          backLabel="Voltar para Hábitos"
          renderContent={(id) => {
            if (id === "insights") {
              return (
                <DiscoveriesView
                  data={data}
                  hidden={hidden}
                  money={money}
                  onNavigate={pickView}
                  onAskJudite={askJudite}
                />
              );
            }

            if (id === "where") {
              return (
                <WhereView
                  data={data}
                  hidden={hidden}
                  money={money}
                  colorByName={colorByName}
                  fixedSplit={fixedSplit}
                  onAskJudite={askJudite}
                />
              );
            }

            if (id === "rhythm") {
              return (
                <RhythmView
                  data={data}
                  hidden={hidden}
                  money={money}
                  colorByName={colorByName}
                />
              );
            }

            if (id === "flow") {
              return <FlowView data={data} hidden={hidden} money={money} />;
            }

            const invSegments: SplitMeterSegment[] =
              !hidden &&
              investmentSummary.withValue.length >= 2 &&
              investmentSummary.total > 0n
                ? investmentSummary.withValue.map((pos, idx) => ({
                    key: pos.name,
                    label: pos.name,
                    percent: Number(
                      (pos.cents * 100n) / investmentSummary.total,
                    ),
                    color:
                      INVESTMENT_COLORS[idx % INVESTMENT_COLORS.length]!,
                    value: money(pos.cents),
                  }))
                : [];

            return (
              <>
                {invSegments.length >= 2 && (
                  <SplitMeter
                    eyebrow="Distribuição"
                    title="Onde está guardado em reais"
                    headline={money(investmentSummary.total)}
                    segments={invSegments}
                    ariaLabel="Distribuição das posições de investimento"
                  />
                )}
                <InvestmentsPanel data={investments} money={money} />
              </>
            );
          }}
        />
      )}
    </div>
  );
}

function buildFixedSplit(
  data: InsightsWire,
  hidden: boolean,
  money: Money,
): { headline?: string; footer: string; segments: SplitMeterSegment[] } {
  const fixedCents = BigInt(data.fixed.fixed);
  const everydayCents = BigInt(data.fixed.everyday);
  const safeFixed = fixedCents > 0n ? fixedCents : 0n;
  const safeEveryday = everydayCents > 0n ? everydayCents : 0n;
  const total = safeFixed + safeEveryday;
  const fixedPct = total > 0n ? Number((safeFixed * 100n) / total) : 0;
  const everydayPct = total > 0n ? 100 - fixedPct : 0;

  const reading = fixedReading(data);
  const headline = hidden ? undefined : money(total);
  const footer = hidden
    ? "Valores ocultos — mostre os valores no topo para ver a divisão."
    : reading || "Sem saídas neste período ainda.";

  const segments: SplitMeterSegment[] = hidden
    ? []
    : [
        {
          key: "fixed",
          label: "Contas fixas",
          percent: fixedPct,
          color: "var(--family-cat-4)",
          value: money(safeFixed),
          hint: "compromissos recorrentes",
        },
        {
          key: "everyday",
          label: "Dia a dia",
          percent: everydayPct,
          color: "var(--family-cat-6)",
          value: money(safeEveryday),
          hint: "onde dá pra ajustar",
        },
      ];

  return { headline, footer, segments };
}

const TIME = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * De quando são os dados, em voz baixa. Mês atual: "atualizado às 11:46".
 * Mês passado: "como estava em 31/08". Mês futuro: ainda não há lançamentos.
 */
function freshLabel(
  data: { today: string; current: boolean; future: boolean },
  month: string,
  at: Date | null,
): string {
  const day = `${data.today.slice(8, 10)}/${data.today.slice(5, 7)}`;
  const time = at ? `atualizado às ${TIME.format(at)}` : "";
  if (!data.current) return `como estava em ${day}`;
  if (data.future)
    return `${monthTitle(month).replace(/ de \d{4}$/, "")} ainda não começou · mostrando até hoje`;
  return time || `até hoje, ${day}`;
}
