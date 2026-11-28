"use client";
import { useMemo, useState } from "react";
import { shiftMonth } from "../../src/domain/card-cycle.ts";
import { brDate } from "../../src/domain/format.ts";
import type { InsightsWire } from "../../src/server/insights.ts";
import { Button } from "../ds/button.tsx";
import { Collapse } from "../ds/collapse.tsx";
import { ExpandingSearch } from "../ds/expanding-search.tsx";
import { Icon } from "../ds/icon.tsx";
import { Panel } from "../ds/panel.tsx";
import { SplitMeter, type SplitMeterSegment } from "../ds/split-meter.tsx";
import { StatusChip } from "../ds/status-chip.tsx";
import { useCategorySpend } from "../hooks/use-category-spend.ts";
import { ddmm } from "../month/format.ts";
import { categoryColor } from "../month/palette.ts";
import { ChoiceChips } from "./choice-chips.tsx";
import {
  buildCategoryHistory,
  buildPlaceStats,
  buildSmallFrequentPlaces,
} from "./habits-model.ts";
import {
  anchorCopy,
  categoryReading,
  placesReading,
  sortPlaces,
  type CategoryPeriod,
  type Money,
  type PlaceOrder,
  type PlacePeriod,
} from "./model.ts";

type WhereTab = "categories" | "places";
type PlaceFilter = "all" | "small" | "heavy";

const WHERE_TABS = [
  ["categories", "Por categoria"],
  ["places", "Lugares que mais pesam"],
] as const;

const PLACE_PERIODS = [
  ["quarter", "3 meses"],
  ["year", "Ano"],
] as const;

const PLACE_FILTERS = [
  ["all", "Todos"],
  ["small", "Pequenos e frequentes"],
  ["heavy", "Maiores gastos"],
] as const;

const PLACE_ORDERS: readonly (readonly [PlaceOrder, string])[] = [
  ["total", "Maior total"],
  ["visits", "Mais vezes"],
  ["average", "Ticket médio"],
  ["last", "Mais recente"],
];

export function WhereView({
  data,
  hidden,
  money,
  colorByName,
  fixedSplit,
  onAskJudite,
}: {
  data: InsightsWire;
  hidden: boolean;
  money: Money;
  colorByName: Map<string, number | null>;
  fixedSplit: {
    headline?: string;
    footer: string;
    segments: SplitMeterSegment[];
  };
  onAskJudite: (prompt: string) => void;
}) {
  const [tab, setTab] = useState<WhereTab>("categories");
  const copy = anchorCopy(data);

  return (
    <div className="flex flex-col gap-5">
      <SplitMeter
        eyebrow={copy.meta}
        title="Contas fixas e dia a dia"
        headline={fixedSplit.headline}
        footer={fixedSplit.footer}
        segments={fixedSplit.segments}
        ariaLabel="Divisão entre contas fixas e dia a dia"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChoiceChips
          label="Explorar gastos"
          options={WHERE_TABS}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === "categories" ? (
        <CategoriesExplorer
          data={data}
          hidden={hidden}
          money={money}
          colorByName={colorByName}
          onAskJudite={onAskJudite}
        />
      ) : (
        <PlacesExplorer
          data={data}
          hidden={hidden}
          money={money}
          onAskJudite={onAskJudite}
        />
      )}
    </div>
  );
}

function CategoriesExplorer({
  data,
  hidden,
  money,
  colorByName,
  onAskJudite,
}: {
  data: InsightsWire;
  hidden: boolean;
  money: Money;
  colorByName: Map<string, number | null>;
  onAskJudite: (prompt: string) => void;
}) {
  const [period, setPeriod] = useState<CategoryPeriod>("month");
  const [expandedName, setExpandedName] = useState<string | null>(null);
  const [showAllItemsFor, setShowAllItemsFor] = useState<string | null>(null);

  const copy = anchorCopy(data);
  const periods = [
    ["month", copy.month],
    ["lastMonth", copy.lastMonth],
    ["quarter", "3 meses"],
  ] as const;
  const sub: Record<CategoryPeriod, string> = {
    month: copy.monthSub,
    lastMonth: copy.lastMonthSub,
    quarter: copy.quarterSub,
  };

  const rows = data.categories[period];
  const anchorMonth = data.today.slice(0, 7);
  const targetMonth =
    period === "month"
      ? anchorMonth
      : period === "lastMonth"
        ? shiftMonth(anchorMonth, -1)
        : null;

  const spend = useCategorySpend(
    targetMonth,
    !hidden && expandedName !== null && targetMonth !== null,
  );

  const positiveSum = rows.reduce(
    (acc, r) => (BigInt(r.cents) > 0n ? acc + BigInt(r.cents) : acc),
    0n,
  );
  const maxCents = rows.reduce(
    (m, r) => (BigInt(r.cents) > m ? BigInt(r.cents) : m),
    1n,
  );
  const netTotal = rows.reduce((acc, r) => acc + BigInt(r.cents), 0n);
  const reading =
    period === "month" && !hidden
      ? categoryReading(rows, money, copy.prevReading)
      : "";

  return (
    <Panel
      title="Por categoria"
      meta={!hidden && rows.length > 0 ? money(netTotal) : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-xs text-muted">{sub[period]}</p>
        <ChoiceChips
          label="Período"
          options={periods}
          value={period}
          onChange={(next) => {
            setPeriod(next);
            setExpandedName(null);
          }}
        />
      </div>

      {hidden ? (
        <p className="m-0 text-sm text-muted">
          Valores ocultos — mostre os valores no topo para explorar categorias.
        </p>
      ) : rows.length === 0 ? (
        <p className="m-0 text-sm text-muted">Nenhum gasto neste período.</p>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          {rows.map((row) => {
            const cents = BigInt(row.cents);
            const prev = row.prev === null ? null : BigInt(row.prev);
            const delta = prev !== null ? cents - prev : null;
            const sharePct =
              positiveSum > 0n && cents > 0n
                ? Math.max(1, Number((cents * 100n) / positiveSum))
                : 0;
            const barWidth =
              cents > 0n && maxCents > 0n
                ? Math.max(4, Number((cents * 100n) / maxCents))
                : 0;
            const color = categoryColor(row.name, colorByName);
            const isOpen = expandedName === row.name;
            const panelId = `cat-detail-${row.name.replace(/\s+/g, "-")}`;
            const history = isOpen ? buildCategoryHistory(data, row.name, 6) : null;
            const detailCategory =
              isOpen && spend.data
                ? spend.data.categories.find((c) => c.name === row.name) ?? null
                : null;
            const showingAll = showAllItemsFor === row.name;
            const visibleItems = detailCategory
              ? showingAll
                ? detailCategory.items
                : detailCategory.items.slice(0, 12)
              : [];

            return (
              <div key={row.name} className="py-1 first:pt-0 last:pb-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() =>
                    setExpandedName((cur) => (cur === row.name ? null : row.name))
                  }
                  className="ui-reset-btn group flex w-full cursor-pointer flex-col gap-2 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex w-full items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="inline-block size-3 shrink-0 rounded-sm"
                        style={{ backgroundColor: color }}
                      />
                      <span className="truncate text-sm font-medium text-ink">
                        {row.name}
                      </span>
                      {sharePct > 0 && (
                        <span className="shrink-0 font-numeric text-xs tabular-nums text-muted">
                          {sharePct}%
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      {delta !== null &&
                        (delta >= 5000n || delta <= -5000n) && (
                          <span
                            className={`hidden font-numeric text-xs font-medium tabular-nums sm:inline ${
                              delta > 0n ? "text-warn" : "text-ok"
                            }`}
                          >
                            {delta > 0n
                              ? `+${money(delta)}`
                              : `-${money(-delta)}`}
                          </span>
                        )}
                      <span className="font-numeric text-sm font-semibold tabular-nums text-ink">
                        {money(cents)}
                      </span>
                      <Icon
                        name="down"
                        size={14}
                        className={`text-muted transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </span>
                  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="block h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: color,
                      }}
                    />
                  </span>
                </button>

                <Collapse id={panelId} open={isOpen}>
                  <div className="mx-2 mb-3 mt-1 flex flex-col gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                    {history && (
                      <CategoryMiniHistory
                        history={history}
                        color={color}
                        money={money}
                      />
                    )}

                    {targetMonth !== null && (
                      <div className="flex flex-col gap-2 border-t border-border/70 pt-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-ink-2">
                            Compras em {row.name}
                          </span>
                          {detailCategory && (
                            <span className="font-numeric text-xs tabular-nums text-muted">
                              {detailCategory.items.length}{" "}
                              {detailCategory.items.length === 1
                                ? "lançamento"
                                : "lançamentos"}
                            </span>
                          )}
                        </div>

                        {spend.loading && !detailCategory && (
                          <div className="flex flex-col gap-1.5">
                            <div className="h-6 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
                            <div className="h-6 animate-pulse rounded bg-surface-2 motion-reduce:animate-none" />
                          </div>
                        )}

                        {spend.error && !detailCategory && (
                          <div className="flex items-center justify-between gap-2 text-xs text-danger">
                            <span>{spend.error}</span>
                            <Button
                              variant="quiet"
                              size="sm"
                              onClick={spend.reload}
                            >
                              Tentar novamente
                            </Button>
                          </div>
                        )}

                        {detailCategory && detailCategory.items.length === 0 && (
                          <p className="m-0 text-xs text-muted">
                            Nenhuma compra detalhada neste mês.
                          </p>
                        )}

                        {visibleItems.length > 0 && (
                          <div className="flex flex-col divide-y divide-border/60">
                            {visibleItems.map((it, idx) => (
                              <div
                                key={`${it.date}-${idx}`}
                                className="flex items-center justify-between gap-3 py-1.5 text-xs"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <span className="shrink-0 font-numeric tabular-nums text-muted">
                                    {ddmm(it.date)}
                                  </span>
                                  <span className="truncate font-medium text-ink">
                                    {it.label}
                                  </span>
                                  {!it.confirmed && (
                                    <StatusChip tone="warn" label="Pendente" />
                                  )}
                                </div>
                                <span className="shrink-0 font-numeric font-semibold tabular-nums text-ink">
                                  {money(BigInt(it.cents))}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {detailCategory && detailCategory.items.length > 12 && (
                          <div>
                            <Button
                              variant="quiet"
                              size="sm"
                              onClick={() =>
                                setShowAllItemsFor(showingAll ? null : row.name)
                              }
                            >
                              {showingAll
                                ? "Mostrar menos"
                                : `Ver todas (${detailCategory.items.length})`}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                      <span className="text-xs text-muted">
                        Toque em outra categoria acima para comparar.
                      </span>
                      <Button
                        variant="quiet"
                        size="sm"
                        icon="sparkle"
                        onClick={() =>
                          onAskJudite(
                            `Quero entender melhor nossos gastos em ${row.name} (${money(cents)} no recorte atual). O que pesa mais e onde dá para otimizar?`,
                          )
                        }
                      >
                        Perguntar à Judite sobre {row.name}
                      </Button>
                    </div>
                  </div>
                </Collapse>
              </div>
            );
          })}
        </div>
      )}

      {reading && (
        <p className="m-0 text-[0.875rem] leading-relaxed text-ink-2">
          <strong className="font-semibold text-ink">{reading}</strong>
        </p>
      )}
    </Panel>
  );
}

function CategoryMiniHistory({
  history,
  color,
  money,
}: {
  history: ReturnType<typeof buildCategoryHistory>;
  color: string;
  money: Money;
}) {
  const maxCents = history.points.reduce(
    (m, p) => (p.cents > m ? p.cents : m),
    1n,
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-ink-2">
          Ritmo nos últimos {history.points.length} meses
        </span>
        {history.closedAvgCents > 0n && (
          <span className="font-numeric text-xs tabular-nums text-muted">
            Média fechada: {money(history.closedAvgCents)}/mês
          </span>
        )}
      </div>
      <div className="grid grid-cols-6 gap-2 pt-1">
        {history.points.map((pt) => {
          const pct =
            pt.cents > 0n && maxCents > 0n
              ? Math.max(8, Number((pt.cents * 100n) / maxCents))
              : 0;
          return (
            <div
              key={pt.month}
              className="flex flex-col items-center gap-1 text-center"
              title={`${pt.short}: ${money(pt.cents)}`}
            >
              <div className="flex h-12 w-full items-end justify-center rounded-md bg-surface px-1 py-1">
                <span
                  className="block w-full rounded-sm transition-[height] duration-300"
                  style={{
                    height: `${pct}%`,
                    backgroundColor: color,
                    opacity: pt.isCurrent ? 0.6 : 1,
                  }}
                />
              </div>
              <span className="text-[0.6875rem] font-medium text-muted">
                {pt.short}
              </span>
              <span className="truncate font-numeric text-[0.625rem] tabular-nums text-ink-2">
                {pt.cents > 0n ? money(pt.cents).replace("R$ ", "") : "—"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlacesExplorer({
  data,
  hidden,
  money,
  onAskJudite,
}: {
  data: InsightsWire;
  hidden: boolean;
  money: Money;
  onAskJudite: (prompt: string) => void;
}) {
  const [period, setPeriod] = useState<PlacePeriod>("quarter");
  const [placeFilter, setPlaceFilter] = useState<PlaceFilter>("all");
  const [order, setOrder] = useState<PlaceOrder>("total");
  const [query, setQuery] = useState("");
  const [pickedCat, setPickedCat] = useState<string>("all");
  const [expandedMerchant, setExpandedMerchant] = useState<string | null>(null);
  const [limit, setLimit] = useState(15);

  const rawList = data.places[period];
  const smallSet = useMemo(() => {
    const months = period === "year" ? 12 : 3;
    return new Set(
      buildSmallFrequentPlaces(rawList, months).places.map((p) => p.merchant),
    );
  }, [rawList, period]);

  const topCategories = useMemo(() => {
    const counts = new Map<string, bigint>();
    for (const p of rawList) {
      if (!p.category) continue;
      counts.set(p.category, (counts.get(p.category) ?? 0n) + BigInt(p.total));
    }
    return [...counts.entries()]
      .sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0))
      .slice(0, 5)
      .map(([name]) => name);
  }, [rawList]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = rawList.filter((p) => {
      if (placeFilter === "small" && !smallSet.has(p.merchant)) return false;
      if (placeFilter === "heavy" && BigInt(p.average) < 12000n) return false;
      if (pickedCat !== "all" && p.category !== pickedCat) return false;
      if (q) {
        const hay = `${p.label} ${p.category ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortPlaces(base, order);
  }, [rawList, placeFilter, smallSet, pickedCat, query, order]);

  const shown = filtered.slice(0, limit);
  const allTotal = rawList.reduce((a, p) => a + BigInt(p.total), 0n);
  const top3Total = sortPlaces(rawList, "total")
    .slice(0, 3)
    .reduce((a, p) => a + BigInt(p.total), 0n);
  const top3Share =
    allTotal > 0n ? Number((top3Total * 100n) / allTotal) : 0;
  const maxShownTotal = shown.reduce(
    (m, p) => (BigInt(p.total) > m ? BigInt(p.total) : m),
    1n,
  );
  const reading = !hidden ? placesReading(rawList, money) : "";

  return (
    <Panel title="Lugares que mais pesam">
      {!hidden && rawList.length > 0 && (
        <p className="m-0 text-xs text-muted tabular-nums">
          {rawList.length} {rawList.length === 1 ? "lugar" : "lugares"} ·{" "}
          {money(allTotal)}{" "}
          {period === "year" ? "no último ano" : "nos últimos 3 meses"}
          {top3Share > 0 && ` · Os 3 maiores concentram ${top3Share}%`}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ChoiceChips
            label="Período"
            options={PLACE_PERIODS}
            value={period}
            onChange={(next) => {
              setPeriod(next);
              setExpandedMerchant(null);
            }}
          />
          <ChoiceChips
            label="Recorte"
            options={PLACE_FILTERS}
            value={placeFilter}
            onChange={setPlaceFilter}
          />
        </div>
        <ExpandingSearch
          label="Buscar lugar ou categoria"
          placeholder="Buscar lugar…"
          value={query}
          onChange={setQuery}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <ChoiceChips
          label="Ordenar por"
          options={PLACE_ORDERS}
          value={order}
          onChange={setOrder}
        />
        {topCategories.length > 1 && (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              aria-pressed={pickedCat === "all"}
              onClick={() => setPickedCat("all")}
              className={`ui-reset-btn cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                pickedCat === "all"
                  ? "border-accent/25 bg-accent-soft font-semibold text-accent-ink"
                  : "border-border bg-surface text-muted hover:text-ink"
              }`}
            >
              Todas
            </button>
            {topCategories.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={pickedCat === cat}
                onClick={() =>
                  setPickedCat((cur) => (cur === cat ? "all" : cat))
                }
                className={`ui-reset-btn cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                  pickedCat === cat
                    ? "border-accent/25 bg-accent-soft font-semibold text-accent-ink"
                    : "border-border bg-surface text-muted hover:text-ink"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {hidden ? (
        <p className="m-0 text-sm text-muted">
          Valores ocultos — mostre os valores no topo para explorar os lugares.
        </p>
      ) : shown.length === 0 ? (
        <p className="m-0 text-sm text-muted">
          Nenhum lugar encontrado com esses filtros.
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-border">
          {shown.map((p) => {
            const stats = buildPlaceStats(p, period);
            const isOpen = expandedMerchant === p.merchant;
            const detailId = `place-${encodeURIComponent(p.merchant)}`;
            const barWidth =
              maxShownTotal > 0n
                ? Math.max(4, Number((stats.totalCents * 100n) / maxShownTotal))
                : 0;
            const headlineValue =
              order === "last"
                ? brDate(p.last).slice(0, 5)
                : order === "average"
                  ? money(stats.avgCents)
                  : money(stats.totalCents);

            return (
              <div key={p.merchant} className="py-1 first:pt-0 last:pb-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={detailId}
                  onClick={() =>
                    setExpandedMerchant((cur) =>
                      cur === p.merchant ? null : p.merchant,
                    )
                  }
                  className="ui-reset-btn flex w-full cursor-pointer flex-col gap-1.5 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="flex w-full items-start justify-between gap-3">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        {p.label}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
                        {p.category && <span>{p.category}</span>}
                        <span className="font-numeric tabular-nums">
                          {p.visits}x · {stats.frequencyLabel}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 pt-0.5">
                      <span className="font-numeric text-sm font-semibold tabular-nums text-ink">
                        {headlineValue}
                      </span>
                      <Icon
                        name="down"
                        size={14}
                        className={`text-muted transition-transform duration-200 ${
                          isOpen ? "rotate-180" : ""
                        }`}
                      />
                    </span>
                  </span>
                  <span className="block h-1 w-full overflow-hidden rounded-full bg-surface-2">
                    <span
                      className="block h-full rounded-full bg-accent/65 transition-[width] duration-300"
                      style={{ width: `${barWidth}%` }}
                    />
                  </span>
                </button>

                <Collapse id={detailId} open={isOpen}>
                  <div className="mx-2 mb-3 mt-1 flex flex-col gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                    <dl className="m-0 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      <div>
                        <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">
                          Total no período
                        </dt>
                        <dd className="m-0 font-numeric text-sm font-semibold tabular-nums text-ink">
                          {money(stats.totalCents)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">
                          Ticket médio
                        </dt>
                        <dd className="m-0 font-numeric text-sm font-semibold tabular-nums text-ink">
                          {money(stats.avgCents)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">
                          Última compra
                        </dt>
                        <dd className="m-0 font-numeric text-sm font-semibold tabular-nums text-ink">
                          {brDate(p.last)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[0.6875rem] uppercase tracking-wide text-muted">
                          Ritmo em 12 meses
                        </dt>
                        <dd className="m-0 font-numeric text-sm font-semibold tabular-nums text-ink">
                          {money(stats.annualCents)}
                        </dd>
                      </div>
                    </dl>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                      <span className="text-xs text-muted">
                        Frequência estimada: {stats.frequencyLabel}
                      </span>
                      <Button
                        variant="quiet"
                        size="sm"
                        icon="sparkle"
                        onClick={() =>
                          onAskJudite(
                            `Gastamos ${money(stats.totalCents)} em ${p.label} (${p.visits} vezes, média de ${money(stats.avgCents)}). Esse hábito está equilibrado ou vale ajustar?`,
                          )
                        }
                      >
                        Analisar com a Judite
                      </Button>
                    </div>
                  </div>
                </Collapse>
              </div>
            );
          })}
        </div>
      )}

      {!hidden && filtered.length > limit && (
        <div>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => setLimit((n) => n + 15)}
          >
            Mostrar mais ({filtered.length - limit} restantes)
          </Button>
        </div>
      )}

      {reading && (
        <p className="m-0 text-[0.875rem] leading-relaxed text-ink-2">
          <strong className="font-semibold text-ink">{reading}</strong>
        </p>
      )}
    </Panel>
  );
}
