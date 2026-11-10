"use client";
// Tela "Mês" NOVA e ISOLADA: vitrine funcional da aba Mês montada só com os
// primitivos do DS (app/ds) + CategoryIcon + formatted. NÃO plugada em
// produção, NÃO toca family.tsx. Reproduz a ESTRUTURA do protótipo final
// (work/prototipos-mes/refino-v2/final.html): toggle de mês, herói "disponível
// nesta semana", callout de risco, lista de compromissos e um gráfico de
// composição — tudo com os componentes do design system.
import type { ReactNode } from "react";
import type { Currency } from "../src/domain/finance.ts";
import type { MonthlyItem } from "../src/server/routine.ts";
import { formatted } from "../src/domain/format.ts";
import { CategoryIcon } from "./family-categories.tsx";
import { Stepper } from "./ds/stepper.tsx";
import { StatBanner } from "./ds/stat-banner.tsx";
import { StatusChip } from "./ds/status-chip.tsx";
import { Callout } from "./ds/callout.tsx";
import { Panel } from "./ds/panel.tsx";
import { RowList } from "./ds/row-list.tsx";
import type { RowProps } from "./ds/row.tsx";
import { BreakdownBar } from "./ds/breakdown-bar.tsx";
import { SegmentedBar } from "./ds/segmented-bar.tsx";
import { AvatarCluster } from "./ds/avatar-cluster.tsx";
import { CountUp } from "./ds/count-up.tsx";
import { analyzeMonth, type MonthAnalysis } from "./month-analysis.ts";
import { TrendChart } from "./ds/trend-chart.tsx";
import {
  pendingGaps,
  visibleBlocks,
  type GapKind,
  type ProjectionMode,
  type ProjectionView,
} from "./projection-view.ts";

// 'YYYY-MM-DD' -> 'DD/MM'.
function ddmm(day: string): string {
  return `${day.slice(8, 10)}/${day.slice(5, 7)}`;
}

// Copy de "Precisa de você" por tipo de lacuna, pela intenção do cliente.
const GAP_TITLE: Record<Exclude<GapKind, "other">, string> = {
  income: "Conte quando o salário entra",
  "stale-balance": "Atualize o saldo das contas",
  bill: "Confira o valor da fatura",
};

// Frase da ressalva no topo: diz POR QUE o número tem ressalva, a partir da
// lacuna de maior peso (as mesmas de "Precisa de você").
function gapSentence(
  g: ReturnType<typeof pendingGaps>[number],
  snapshotDate: string | null,
  currency: Currency,
): string {
  const amount =
    g.impactCents === "unbounded" ? null : formatted(g.impactCents, currency);
  switch (g.kind) {
    case "stale-balance":
      return snapshotDate
        ? `O saldo das contas é de ${ddmm(snapshotDate)}. Até a próxima leitura, descontamos ${amount} de gasto estimado.`
        : `O saldo das contas pode estar desatualizado. Descontamos ${amount} de gasto estimado.`;
    case "income":
      return "Ainda não sabemos quando o salário entra.";
    case "bill":
      return `Uma fatura ainda não fechou. O valor é estimado e pode mudar ${amount}.`;
    default:
      return g.reason || "Um dos valores ainda é estimado.";
  }
}

type Category = { id: string; name: string; colorIndex?: number | null };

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

// Rótulo do mês em pt-BR a partir de 'YYYY-MM' (capitalizado), sem lib de data.
function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Palavra de status do herói por cenário (copy do protótipo final).
const SCENARIO_WORD: Record<MonthAnalysis["scenario"], string> = {
  positivo: "Dentro do plano",
  risco: "Exige atenção",
  insuficiente: "Dados incompletos",
  futuro: "Estimativa",
  encerrado: "Realizado",
};

// Copy e tom do DS por estado de confiança da PROJEÇÃO (motor F0d). Enquadrado
// pela intenção do cliente, sem jargão técnico.
const CONFIDENCE_WORD: Record<ProjectionView["hero"]["state"], string> = {
  CONFIRMADO: "Confiável",
  COM_RESSALVA: "Com ressalva",
  DEPENDE_DE_DADOS: "Faltam dados",
  SEM_FOLGA: "Sem folga",
  INDETERMINADO: "Indeterminado",
};
function confidenceTone(
  state: ProjectionView["hero"]["state"],
): MonthAnalysis["tone"] {
  switch (state) {
    case "CONFIRMADO":
      return "ok";
    case "SEM_FOLGA":
      return "danger";
    case "INDETERMINADO":
      return "neutral";
    default:
      return "warn";
  }
}

// Cor FIXA da categoria: categories.color_index (migration 024) -> token
// --family-cat-N. Nunca pela posição na barra, que muda de mês para mês.
// "Cartões" (fatura) e o que não é categoria cadastrada têm token próprio.
function categoryColor(
  name: string,
  colorByName: Map<string, number | null>,
): string {
  if (name === "Cartões") return "var(--family-cat-cards)";
  const index = colorByName.get(name);
  return index == null
    ? "var(--family-cat-none)"
    : `var(--family-cat-${index + 1})`;
}

// Número do herói/banner subindo de 0 até o valor (CountUp é number puro, sem
// domínio): convertemos os centavos-string pra reais só pra animar e voltamos
// a formatted() em cada quadro, que é quem sabe moeda/sinal. O valor FINAL
// renderizado continua vindo de formatted() sobre os centavos exatos — o
// number só passa pelos quadros intermediários da subida.
function countUpMoney(cents: string, currency: Currency): ReactNode {
  const target = Number(BigInt(cents)) / 100;
  return (
    <CountUp
      value={target}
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
  const a = analyzeMonth(items, month);
  const show = visibleBlocks(mode);
  const isFuture = mode === "future";

  // Quando a projeção de caixa (motor F0/F1) está presente, ela é a fonte fiel
  // ao protótipo. Derivamos os blocos dela; os valores são centavos-string
  // (BigInt.toString()), formatados só na borda via formatted(). Sem projeção,
  // a tela cai no modelo de itens abaixo (fallback até o F1 ligar a rota).
  const pv = projection ?? null;
  const colorByName = new Map(categories.map((c) => [c.name, c.colorIndex ?? null]));
  // "Seu mês" pela projeção: faixas já saiu / a pagar / estimado / entradas.
  const pvFlowSegments = pv
    ? [
        { value: Math.max(Number(BigInt(pv.flow.firmCents) / 100n), 0), color: "var(--family-cat-6)" },
        { value: Math.max(Number(BigInt(pv.flow.estimatedCents) / 100n), 0), color: "var(--family-warn)" },
      ].filter((s) => s.value > 0)
    : [];
  const pvFlowRows: RowProps[] = pv
    ? [
        { sw: "var(--family-cat-6)", title: "A pagar", trail: { value: formatted(pv.flow.firmCents, currency), tone: "accent" as const }, bordered: false },
        { sw: "var(--family-warn)", title: "Estimado", trail: { value: formatted(pv.flow.estimatedCents, currency), tone: "warn" as const }, bordered: false },
        // Entradas não entra na barra acima (ela é só A pagar vs Estimado, a
        // pendência de saída partida por confiança) — por isso fica separada
        // por um fio, em vez de parecer uma 3ª fatia que a barra "esqueceu".
        { sw: "var(--family-cat-4)", title: "Entradas previstas", trail: { value: formatted(pv.flow.incomingCents, currency), tone: "ok" as const }, bordered: true },
      ]
    : [];
  // "O que vem" pela projeção: compromissos datados em aberto, já ordenados.
  // Só até o fim do mês selecionado (o vencido continua: cai em hoje).
  const pvUpcomingRows: RowProps[] = pv
    ? pv.upcoming.filter((u) => u.date.slice(0, 7) <= month).map((u) => ({
        icon:
          u.direction === "in" ? (
            "↑"
          ) : (
            <CategoryIcon
              name={u.category ?? (u.key.startsWith("bill:") ? "Cartões" : u.label)}
            />
          ),
        tone: u.direction === "in" ? ("ok" as const) : ("accent" as const),
        // Mesma cor fixa da categoria usada em "Composição das saídas".
        catColor:
          u.direction === "in"
            ? undefined
            : categoryColor(
                u.category ?? (u.key.startsWith("bill:") ? "Cartões" : ""),
                colorByName,
              ),
        title: u.label,
        sub: `${u.direction === "in" ? "entra" : "vence"} ${u.date.slice(8, 10)}/${u.date.slice(5, 7)}`,
        trail: {
          value: (u.direction === "in" ? "+" : "−") + formatted(u.cents, currency),
          tone: u.direction === "in" ? ("ok" as const) : undefined,
        },
        bordered: true,
      }))
    : [];
  // "Precisa de você" pela projeção: as lacunas (gaps) que o motor classificou.
  const pvGapRows: RowProps[] = pv
    ? pendingGaps(pv.gaps).map((g) => ({
        icon: "?",
        tone: "warn" as const,
        title:
          g.kind === "other" ? g.reason || "Confira este valor" : GAP_TITLE[g.kind],
        sub:
          g.impactCents === "unbounded"
            ? "Sem isso, a gente não consegue calcular o mês."
            : `Pode mudar o saldo em ${formatted(g.impactCents, currency)}.`,
        bordered: true,
      }))
    : [];
  // "Caminho do saldo" pela projeção: saldo conservador dia a dia. Reais em
  // number só para o desenho; os valores exatos ficam no banner e no herói.
  const pvPath = pv
    ? pv.path.map((p) => ({ x: ddmm(p.day), v: Number(BigInt(p.cents)) / 100 }))
    : [];
  const pvLow = pv ? pv.hero.low : null;
  const pvPending = pv ? pendingGaps(pv.gaps) : [];
  const pvReason =
    pv && pvPending.length > 0 ? (
      <p className="ds-caption">
        <strong>{pv.hero.state === "COM_RESSALVA" ? "Ressalva:" : "Por quê:"}</strong>{" "}
        {gapSentence(pvPending[0], pv.start.date, currency)}
        {pvPending.length > 1
          ? ` E mais ${pvPending.length - 1} ${pvPending.length === 2 ? "ponto" : "pontos"} em Precisa de você.`
          : null}
      </p>
    ) : null;

  // Herói: valor é um ReactNode já formatado em centavos exatos via formatted()
  // — MoneyText quer number e só serviria convertendo Number(BigInt(cents))/100
  // (perda de centavos / float), então preferimos a string formatada.
  const heroValue: ReactNode =
    a.weekAvailable !== null
      ? countUpMoney(a.weekAvailable, currency)
      : a.scenario === "futuro"
        ? "Ainda não começou"
        : a.scenario === "encerrado"
          ? countUpMoney(a.leftover, currency)
          : "Informe os valores";
  const heroIsTitle = a.weekAvailable === null;

  // Compromissos em aberto, maior valor primeiro: cada um vira uma Row com o
  // ícone da categoria no lead e o valor (formatted) no trail.
  const catById = new Map(categories.map((c) => [c.id, c.name]));
  const openRows: RowProps[] = items
    .filter((i) => i.status !== "done" && i.planned_cents !== null)
    .sort((x, y) => Number(BigInt(y.planned_cents!) - BigInt(x.planned_cents!)))
    .map((i) => {
      const catName = i.category_id ? catById.get(i.category_id) : null;
      const isIncome = i.purpose === "income";
      return {
        icon: <CategoryIcon name={catName ?? i.label} />,
        tone: isIncome ? "ok" : "accent",
        title: i.label,
        sub: i.due_date ? `vence ${i.due_date.slice(8, 10)}` : undefined,
        // trail tonal: valor em centavos exatos (formatted), cor por token.
        trail: {
          value: formatted(i.planned_cents!, currency),
          tone: isIncome ? ("ok" as const) : undefined,
        },
      } satisfies RowProps;
    });

  // Composição de saídas por categoria (gráfico do final.html): barra 100%
  // empilhada. Pesos em reais (Number só p/ proporção visual; o valor exato
  // continua na lista acima). Agrupa despesas em aberto por categoria.
  const byCat = new Map<string, number>();
  for (const i of items) {
    if (i.purpose === "income" || i.planned_cents === null) continue;
    const key = (i.category_id && catById.get(i.category_id)) || i.label;
    byCat.set(key, (byCat.get(key) ?? 0) + Number(BigInt(i.planned_cents) / 100n));
  }
  // Com projeção, a composição sai dos fluxos de saída (categoria resolvida no
  // coletor); sem ela, dos itens do plano.
  const segments = (
    pv
      ? pv.categories.map((c) => [c.label, Number(BigInt(c.cents) / 100n)] as const)
      : [...byCat.entries()]
  ).map(([label, value]) => ({
    label,
    value,
    color: categoryColor(label, colorByName),
  }));

  // Bloco "Seu mês" (flow do final.html): três faixas — entradas, saídas
  // comprometidas e a sobra (ou o estouro). Pesos em reais só p/ proporção
  // visual; os valores exatos saem de formatted() sobre os centavos de `a`.
  const committedR = Number(BigInt(a.committed) + BigInt(a.billsPaid)) / 100;
  const leftoverCents = BigInt(a.leftover);
  const flowSegments = [
    { value: committedR, color: "var(--family-cat-6)" },
    {
      value: Math.max(Number((leftoverCents < 0n ? -leftoverCents : leftoverCents) / 100n), 0),
      color: leftoverCents < 0n ? "var(--family-danger)" : "var(--family-lime)",
    },
  ];
  // Legenda enxuta do flow: entradas / saídas / sobra, cada uma com swatch.
  const flowRows: RowProps[] = [
    {
      sw: "var(--family-success)",
      title: "Entradas",
      trail: { value: formatted(a.incomePlanned, currency), tone: "ok" as const },
      bordered: false,
    },
    {
      sw: "var(--family-cat-6)",
      title: "Saídas",
      trail: { value: formatted((BigInt(a.committed) + BigInt(a.billsPaid)).toString(), currency) },
      bordered: false,
    },
    {
      sw: leftoverCents < 0n ? "var(--family-danger)" : "var(--family-lime)",
      title: leftoverCents < 0n ? "Estouro" : "Sobra prevista",
      trail: {
        value: formatted(a.leftover, currency),
        tone: leftoverCents < 0n ? ("danger" as const) : ("ok" as const),
      },
      bordered: false,
    },
  ];

  // Bloco "Precisa de você" (pending do final.html): o que exige ação, por
  // prioridade — vencidas primeiro (tom danger), depois itens sem valor que
  // deixam o mês parcial (tom warn). Deriva direto da análise.
  const pendingRows: RowProps[] = [
    ...a.overdueItems
      .slice()
      .sort((x, y) =>
        Number(BigInt(y.planned_cents ?? "0") - BigInt(x.planned_cents ?? "0")),
      )
      .map((i) => {
        return {
          icon: "!",
          tone: "danger" as const,
          solid: true,
          title: i.label,
          sub: i.due_date ? `venceu dia ${i.due_date.slice(8, 10)}` : "vencida",
          trail:
            i.planned_cents !== null
              ? { value: formatted(i.planned_cents, currency), tone: "danger" as const }
              : undefined,
          bordered: true,
        } satisfies RowProps;
      }),
    ...a.unknownItems.map((i) => {
      const catName = i.category_id ? catById.get(i.category_id) : null;
      return {
        icon: <CategoryIcon name={catName ?? i.label} />,
        tone: "warn" as const,
        title: i.label,
        sub: "sem valor definido",
        bordered: true,
      } satisfies RowProps;
    }),
  ];

  // Breakdown "Seu mês": agora mora dentro do herói (expand do StatBanner) —
  // é a explicação de como chegamos no número, não mais um painel à parte.
  // null nas mesmas condições que antes escondiam o Panel "Seu mês".
  const flowBreakdown: ReactNode | null = !show.flow
    ? null
    : pv ? (
        <>
          <div className="ds-stat-expand-h">
            <span>Seu mês</span>
            <span className="ds-panel-meta">projeção</span>
          </div>
          <SegmentedBar segments={pvFlowSegments} aria="a pagar e estimado no mês" />
          <RowList rows={pvFlowRows} bordered={false} />
        </>
      ) : a.scenario !== "insuficiente" && a.scenario !== "futuro" ? (
        <>
          <div className="ds-stat-expand-h">
            <span>Seu mês</span>
            <span className="ds-panel-meta">
              {a.partial ? "parcial" : a.scenario === "encerrado" ? "realizado" : "projeção"}
            </span>
          </div>
          <SegmentedBar segments={flowSegments} aria="entradas, saídas e sobra do mês" />
          <RowList rows={flowRows} bordered={false} />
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
        caption={
          statusWord ??
          (a.partial ? "projeção parcial" : SCENARIO_WORD[a.scenario])
        }
        prevLabel="Mês anterior"
        nextLabel="Próximo mês"
        onPrev={() => onMoveMonth(a.prevMonth)}
        onNext={() => onMoveMonth(a.nextMonth)}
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
      {pv && isFuture ? (
        // Mês seguinte: só estimativa. O topo mostra o saldo previsto no 1º dia
        // do mês, nunca "Livre até o salário" nem "nesta semana". Sem saldo
        // de partida (startCents null) mostra o estado, sem fabricar 0.
        <StatBanner
          inverted
          eyebrow={`Saldo previsto em ${ddmm(pv.start.date ?? `${month}-01`)}`}
          value={
            pv.start.cents !== null
              ? countUpMoney(pv.start.cents, currency)
              : "Sem saldo previsto"
          }
          title={false}
          neg={pv.start.cents !== null && BigInt(pv.start.cents) < 0n}
          caption={`No pior dia (${pv.hero.low.day.slice(8, 10)}/${pv.hero.low.day.slice(5, 7)}), o saldo chega a ${formatted(pv.hero.low.cents, currency)}.`}
          trailing={<StatusChip tone={confidenceTone(pv.hero.state)} label={CONFIDENCE_WORD[pv.hero.state]} />}
          expand={heroExpand}
        >
          {pvReason}
        </StatBanner>
      ) : pv && pv.hero.availableCents !== null ? (
        // F2: há número de "quanto dá pra gastar" (estados COM_RESSALVA/
        // CONFIRMADO). Mostra o valor com o rótulo "Livre até DD/MM", onde a
        // data é o fim do horizonte (o número é o menor saldo da janela). A palavra
        // do estado continua no StatusChip (ressalva). Semanal é F3: nunca
        // "nesta semana" aqui.
        <StatBanner
          inverted
          eyebrow={`Livre até ${ddmm(pv.hero.horizonEnd)}`}
          value={countUpMoney(pv.hero.availableCents, currency)}
          title={false}
          caption={`No pior dia (${pv.hero.low.day.slice(8, 10)}/${pv.hero.low.day.slice(5, 7)}), o saldo chega a ${formatted(pv.hero.low.cents, currency)}.`}
          trailing={<StatusChip tone={confidenceTone(pv.hero.state)} label={CONFIDENCE_WORD[pv.hero.state]} />}
          expand={heroExpand}
        >
          {pvReason}
        </StatBanner>
      ) : pv ? (
        // F2: sem número calculável (INDETERMINADO/SEM_FOLGA/DEPENDE_DE_DADOS).
        // Mantém a palavra do estado como título, sem inventar um valor.
        <StatBanner
          inverted
          eyebrow="Seu mês até o salário"
          value={CONFIDENCE_WORD[pv.hero.state]}
          title
          caption={`No pior dia (${pv.hero.low.day.slice(8, 10)}/${pv.hero.low.day.slice(5, 7)}), o saldo chega a ${formatted(pv.hero.low.cents, currency)}.`}
          trailing={<StatusChip tone={confidenceTone(pv.hero.state)} label={CONFIDENCE_WORD[pv.hero.state]} />}
          expand={heroExpand}
        >
          {pvReason}
        </StatBanner>
      ) : (
        <StatBanner
          inverted
          eyebrow="Disponível nesta semana"
          value={heroValue}
          title={heroIsTitle}
          neg={a.scenario === "encerrado" && BigInt(a.leftover) < 0n}
          caption={
            a.scenario === "futuro"
              ? "Este mês ainda não tem planejamento."
              : a.scenario === "insuficiente"
                ? "Preencha os valores em aberto para a gente projetar."
                : "Fatia da sobra prevista proporcional aos dias que faltam."
          }
          trailing={
            <StatusChip tone={a.tone} label={SCENARIO_WORD[a.scenario]} />
          }
          expand={heroExpand}
        />
      )}

      {pv ? (
        pv.deficit ? (
          <Callout
            tone="danger"
            icon="!"
            title={`O saldo fica negativo em ${ddmm(pv.deficit.day)}`}
            meta={`Faltam ${formatted(pv.deficit.cents, currency)} para cobrir as saídas`}
          >
            Reveja os compromissos em aberto ou registre entradas que faltam.
          </Callout>
        ) : null
      ) : a.scenario === "risco" ? (
        <Callout
          tone="danger"
          icon="!"
          title="As saídas passam das entradas neste mês"
          meta={`Faltam ${formatted(
            (BigInt(a.leftover) < 0n
              ? -BigInt(a.leftover)
              : BigInt(a.leftover)
            ).toString(),
            currency,
          )} para fechar o plano`}
        >
          Reveja os compromissos em aberto ou registre entradas que faltam.
        </Callout>
      ) : null}

      {a.unknownItems.length > 0 ? (
        <Callout
          tone="warn"
          icon="?"
          title={`${a.unknownItems.length} ${
            a.unknownItems.length === 1 ? "item sem valor" : "itens sem valor"
          }`}
          meta="O total do mês está parcial"
        >
          {a.unknownItems.map((i) => i.label).join(", ")}
        </Callout>
      ) : null}

        </>
      ) : null}

      {segments.length > 0 ? (
        <Panel title="Composição das saídas" meta="por categoria">
          <BreakdownBar
            showPercent
            segments={segments}
            aria="composição das saídas planejadas por categoria"
          />
        </Panel>
      ) : null}

      {show.upcoming ? (
        <Panel title="Vem aí" meta="em aberto">
          {(pv ? pvUpcomingRows : openRows).length > 0 ? (
            <RowList rows={pv ? pvUpcomingRows : openRows} />
          ) : (
            <p className="ds-caption">Nada em aberto neste mês.</p>
          )}
        </Panel>
      ) : null}

      {show.gaps && (pv ? pvGapRows : pendingRows).length > 0 ? (
        <Panel title="Precisa de você" meta="por prioridade">
          <RowList rows={pv ? pvGapRows : pendingRows} />
        </Panel>
      ) : null}

      {show.path ? (
      <Panel
        title="Caminho do saldo"
        meta={
          pv && pv.path.length > 0
            ? `até ${ddmm(pv.path[pv.path.length - 1].day)}`
            : balanceCents != null
              ? "saldo atual"
              : undefined
        }
      >
        {pv ? (
          <>
            {!isFuture && pv.start.cents !== null ? (
              <StatBanner
                eyebrow="Nas contas agora"
                value={countUpMoney(pv.start.cents, currency)}
                neg={BigInt(pv.start.cents) < 0n}
                caption={
                  pv.start.date
                    ? `Saldo informado em ${ddmm(pv.start.date)}.`
                    : "Soma do saldo atual de todas as contas."
                }
              />
            ) : null}
            <TrendChart
              data={pvPath}
              splitAt={pvPath[0]?.x}
              threshold={{ value: 0, label: "zero" }}
              point={
                pvLow
                  ? {
                      x: ddmm(pvLow.day),
                      v: Number(BigInt(pvLow.cents)) / 100,
                      label: "pior dia",
                    }
                  : undefined
              }
              aria="saldo previsto dia a dia até o próximo salário"
              empty={pvPath.length === 0}
              emptyText="Sem movimentos previstos no período."
            />
          </>
        ) : balanceCents != null ? (
          <StatBanner
            eyebrow="Nas contas agora"
            value={countUpMoney(balanceCents, currency)}
            neg={BigInt(balanceCents) < 0n}
            caption="Soma do saldo atual de todas as contas."
          />
        ) : (
          <p className="ds-caption">
            Informe o saldo da conta para a gente projetar o caminho.
          </p>
        )}
      </Panel>
      ) : null}
    </div>
  );
}
