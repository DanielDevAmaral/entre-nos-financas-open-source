"use client";
import { useMemo, useState } from "react";
import { AccordionGroup } from "../ds/accordion-group.tsx";
import { Button } from "../ds/button.tsx";
import { Collapse } from "../ds/collapse.tsx";
import { Icon } from "../ds/icon.tsx";
import { InsightCard, type InsightTone } from "../ds/insight-card.tsx";
import { StatusChip } from "../ds/status-chip.tsx";
import type { InsightsWire } from "../../src/server/insights.ts";
import { ChoiceChips } from "./choice-chips.tsx";
import {
  buildHabitDiscoveries,
  buildHabitLevers,
  type DiscoveryGroup,
  type HabitDiscovery,
  type HabitView,
} from "./habits-model.ts";
import { LiveMoney } from "./live-money.tsx";
import type { Money } from "./model.ts";

type FilterKind = "all" | DiscoveryGroup;

const toneChipClass: Record<InsightTone, string> = {
  neutral: "bg-surface-2 text-muted",
  accent: "bg-accent-soft text-accent-ink",
  ok: "bg-ok-bg text-ok",
  warn: "bg-warn-bg text-warn",
  danger: "bg-danger-bg text-danger",
};

const toneEyebrowClass: Record<InsightTone, string> = {
  neutral: "text-muted",
  accent: "text-accent-ink",
  ok: "text-ok",
  warn: "text-warn",
  danger: "text-danger",
};

const ADJUST_STEPS = [
  ["10", "-10%"],
  ["20", "-20%"],
  ["30", "-30%"],
  ["50", "-50%"],
] as const;

export function DiscoveriesView({
  data,
  hidden,
  money,
  onNavigate,
  onAskJudite,
}: {
  data: InsightsWire;
  hidden: boolean;
  money: Money;
  onNavigate: (view: HabitView) => void;
  onAskJudite: (prompt: string) => void;
}) {
  const [filter, setFilter] = useState<FilterKind>("all");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [pickedLeverId, setPickedLeverId] = useState<string>("");
  const [pctText, setPctText] = useState<(typeof ADJUST_STEPS)[number][0]>("20");

  const discoveries = useMemo(
    () => (hidden ? [] : buildHabitDiscoveries(data, money)),
    [data, hidden, money],
  );
  const levers = useMemo(
    () => (hidden ? [] : buildHabitLevers(data)),
    [data, hidden],
  );

  if (hidden) {
    return (
      <InsightCard
        variant="card"
        icon={<Icon name="eye" size={16} />}
        eyebrow="Privacidade"
        title="Valores ocultos — mostre os valores no topo para analisar seus hábitos."
        tone="neutral"
      />
    );
  }

  const counts = {
    attention: discoveries.filter((d) => d.group === "attention").length,
    savings: discoveries.filter((d) => d.group === "savings").length,
    positive: discoveries.filter((d) => d.group === "positive").length,
  };

  const filterOptions: [FilterKind, string][] = [
    ["all", `Tudo (${discoveries.length})`],
    ...(counts.attention > 0
      ? ([["attention", `Atenção (${counts.attention})`]] as [FilterKind, string][])
      : []),
    ...(counts.savings > 0
      ? ([["savings", `Economia (${counts.savings})`]] as [FilterKind, string][])
      : []),
    ...(counts.positive > 0
      ? ([["positive", `Positivo (${counts.positive})`]] as [FilterKind, string][])
      : []),
  ];

  const effectiveFilter = filterOptions.some(([k]) => k === filter)
    ? filter
    : "all";
  const visible =
    effectiveFilter === "all"
      ? discoveries
      : discoveries.filter((d) => d.group === effectiveFilter);

  const potentialMonthly = discoveries.reduce(
    (acc, d) => acc + (d.savingsMonthlyCents ?? 0n),
    0n,
  );

  const activeLever =
    levers.find((l) => l.id === pickedLeverId) ?? levers[0] ?? null;
  const pct = BigInt(pctText);
  const savedMonthly = activeLever
    ? (activeLever.monthlyCents * pct) / 100n
    : 0n;
  const savedYearly = savedMonthly * 12n;
  const projectedKeptAvg = data.summary
    ? BigInt(data.summary.keptAvg) + savedMonthly
    : null;

  const toggleEvidence = (id: string) =>
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="flex flex-col gap-5">
      {discoveries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {filterOptions.length > 1 ? (
            <ChoiceChips
              label="Filtrar descobertas"
              options={filterOptions}
              value={effectiveFilter}
              onChange={setFilter}
            />
          ) : (
            <span />
          )}
          {potentialMonthly > 0n && (
            <StatusChip
              tone="ok"
              label={`Fôlego estimado: até ${money(potentialMonthly)}/mês`}
            />
          )}
        </div>
      )}

      {visible.length === 0 ? (
        <InsightCard
          variant="card"
          icon={<Icon name="check" size={16} />}
          eyebrow="Ritmo estável"
          title="Tudo dentro do ritmo habitual neste período."
          detail="Conforme novos meses fecham e mais compras chegam, os padrões aparecem aqui."
          tone="ok"
        />
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((item) => (
            <DiscoveryCard
              key={item.id}
              item={item}
              open={!!expanded[item.id]}
              onToggle={() => toggleEvidence(item.id)}
              onNavigate={onNavigate}
              onAskJudite={onAskJudite}
            />
          ))}
        </div>
      )}

      {activeLever && (
        <AccordionGroup
          variant="card"
          defaultOpen
          title="Simulador rápido de hábito"
          subtitle="Teste quanto sobra por mês e em 1 ano ajustando um hábito real"
          trailing={
            <span className="font-numeric text-xs font-semibold text-ok tabular-nums">
              +{money(savedMonthly)}/mês
            </span>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-muted">
                Escolha o que ajustar
              </span>
              <div className="flex flex-wrap gap-1.5">
                {levers.map((lever) => {
                  const selected = lever.id === activeLever.id;
                  return (
                    <button
                      key={lever.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPickedLeverId(lever.id)}
                      className={`ui-reset-btn inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        selected
                          ? "border-accent/30 bg-accent-soft font-semibold text-accent-ink"
                          : "border-border bg-surface-2/60 font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                      }`}
                    >
                      <span>{lever.label}</span>
                      <span className="font-numeric text-[0.6875rem] tabular-nums opacity-75">
                        {money(lever.monthlyCents)}/mês
                      </span>
                    </button>
                  );
                })}
              </div>
              <span className="text-xs text-muted">{activeLever.sub}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">
                Redução no hábito
              </span>
              <ChoiceChips
                label="Percentual de ajuste"
                options={ADJUST_STEPS}
                value={pctText}
                onChange={setPctText}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-surface-2/50 px-3.5 py-2.5">
                <span className="block text-[0.6875rem] font-medium uppercase tracking-wide text-muted">
                  Economia por mês
                </span>
                <span className="mt-0.5 block font-numeric text-base font-semibold tabular-nums text-ok">
                  <LiveMoney cents={savedMonthly} hidden={false} />
                </span>
              </div>
              <div className="rounded-xl border border-border bg-surface-2/50 px-3.5 py-2.5">
                <span className="block text-[0.6875rem] font-medium uppercase tracking-wide text-muted">
                  Em 12 meses
                </span>
                <span className="mt-0.5 block font-numeric text-base font-semibold tabular-nums text-ink">
                  <LiveMoney cents={savedYearly} hidden={false} />
                </span>
              </div>
              {projectedKeptAvg !== null && (
                <div className="rounded-xl border border-border bg-surface-2/50 px-3.5 py-2.5">
                  <span className="block text-[0.6875rem] font-medium uppercase tracking-wide text-muted">
                    Nova sobra média
                  </span>
                  <span
                    className={`mt-0.5 block font-numeric text-base font-semibold tabular-nums ${
                      projectedKeptAvg < 0n ? "text-danger" : "text-ink"
                    }`}
                  >
                    <LiveMoney cents={projectedKeptAvg} hidden={false} />
                  </span>
                </div>
              )}
            </div>
          </div>
        </AccordionGroup>
      )}
    </div>
  );
}

function DiscoveryCard({
  item,
  open,
  onToggle,
  onNavigate,
  onAskJudite,
}: {
  item: HabitDiscovery;
  open: boolean;
  onToggle: () => void;
  onNavigate: (view: HabitView) => void;
  onAskJudite: (prompt: string) => void;
}) {
  const evidenceId = `discovery-ev-${item.id}`;
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className={`mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${toneChipClass[item.tone]}`}
        >
          <Icon name={item.icon} size={17} />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span
              className={`text-xs font-medium uppercase tracking-wide ${toneEyebrowClass[item.tone]}`}
            >
              {item.eyebrow}
            </span>
            {item.metric && (
              <span className="font-numeric text-xs font-semibold tabular-nums text-ink-2">
                {item.metric}
              </span>
            )}
          </div>
          <h3 className="m-0 text-[0.9375rem] font-semibold leading-snug tracking-tight text-ink">
            {item.title}
          </h3>
          <p className="m-0 text-xs leading-relaxed text-muted">{item.detail}</p>
          {item.savingsHint && (
            <p className="m-0 pt-0.5 text-xs font-medium text-ok">
              {item.savingsHint}
            </p>
          )}
        </div>
      </div>

      {item.evidence.length > 0 && (
        <Collapse id={evidenceId} open={open}>
          <dl className="m-0 grid grid-cols-1 gap-2 rounded-xl border border-border bg-surface-2/50 p-3 sm:grid-cols-2">
            {item.evidence.map((ev, idx) => (
              <div
                key={idx}
                className="flex min-w-0 items-baseline justify-between gap-2 border-b border-border/60 pb-1.5 last:border-b-0 last:pb-0 sm:border-b-0 sm:pb-0"
              >
                <dt className="min-w-0 text-xs text-muted">
                  <span className="block truncate font-medium text-ink-2">
                    {ev.label}
                  </span>
                  {ev.sub && (
                    <span className="block text-[0.6875rem] text-muted">
                      {ev.sub}
                    </span>
                  )}
                </dt>
                <dd className="m-0 shrink-0 font-numeric text-xs font-semibold tabular-nums text-ink">
                  {ev.value}
                </dd>
              </div>
            ))}
          </dl>
        </Collapse>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.evidence.length > 0 && (
            <Button
              variant="quiet"
              size="sm"
              aria-expanded={open}
              aria-controls={evidenceId}
              onClick={onToggle}
            >
              {open ? "Ocultar números" : "Ver números"}
            </Button>
          )}
          {item.targetView && item.targetLabel && (
            <Button
              variant="quiet"
              size="sm"
              icon="right"
              onClick={() => onNavigate(item.targetView!)}
            >
              {item.targetLabel}
            </Button>
          )}
        </div>
        <Button
          variant="quiet"
          size="sm"
          icon="sparkle"
          onClick={() => onAskJudite(item.juditePrompt)}
        >
          Analisar com a Judite
        </Button>
      </div>
    </article>
  );
}
