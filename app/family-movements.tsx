"use client";
import { useEffect, useMemo, useState } from "react";
import type { readState } from "../src/server/state.ts";
import { formatted, brDate } from "../src/domain/format.ts";
import type { Currency } from "../src/domain/finance.ts";
import {
  movementGroup,
  movementRows,
  movementTitle,
  movementTotals,
  visibleMovements,
  type Movement,
  type MovementFilter,
} from "../src/domain/movements.ts";
import { FamilyIcon } from "./family-extras";
import { Button } from "./ds/button";
import type { KindChoices } from "./movements/change-kind-dialog";
import {
  needsCategory,
  needsCounter,
  otherSide,
  type AdjustDraft,
} from "../src/domain/movement-kind.ts";
import { rowAction } from "./fixed/fixed-row-model.ts";
import { Panel } from "./ds/panel";
import { Callout } from "./ds/callout";
import { Segmented } from "./ds/segmented";
import { Select } from "./ds/select";
import { ExpandingSearch } from "./ds/expanding-search";
import { Collapse } from "./ds/collapse";
import { cx } from "./ds/shared";
import { Icon } from "./ds/icon";
import { Stat, Stats } from "./ds/stat";
import { today } from "./lib/dates.ts";
import { outflowTotals } from "./budgets/outflow-model.ts";
import { categoryColor as paletteCategoryColor } from "./month/palette.ts";
import {
  CategorizeDialog,
  type CategorizeTarget,
} from "./movements/categorize-dialog";
import { MovementRow } from "./movements/movement-row";

const VALID_FILTERS = new Set<MovementFilter>([
  "all",
  "income",
  "expense",
  "transfer",
  "card",
  "fixed",
  "review",
]);

const filters: [MovementFilter, string][] = [
  ["all", "Todos"],
  ["expense", "Gastos"],
  ["income", "Entradas"],
  ["review", "A conferir"],
];

const SPECIFIC_FILTER_LABELS: Partial<Record<MovementFilter, string>> = {
  card: "Compras no cartão",
  fixed: "Contas fixas",
  transfer: "Entre contas",
};

const NEUTRAL_KINDS = new Set([
  "transfer",
  "fx",
  "card_payment",
  "investment_buy",
  "investment_sell",
]);

type State = Awaited<ReturnType<typeof readState>>;

async function postApiJson<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: "POST",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      data.error || "Não foi possível concluir. Tente novamente.",
    );
  return data as T;
}

async function postApi(path: string, body: unknown): Promise<void> {
  await postApiJson<unknown>(path, body);
}

function groupByDate(list: Movement[]): Map<string, Movement[]> {
  const groups = new Map<string, Movement[]>();
  for (const row of list)
    groups.set(row.date, [...(groups.get(row.date) ?? []), row]);
  return groups;
}

function dateHeading(date: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(date + "T12:00:00Z"));
}

function summarizeSubtotal(
  list: Movement[],
  singular: string,
  plural: string,
  money: (amount: string) => string,
  showSubtotal: boolean,
): string {
  const count = `${list.length} ${list.length === 1 ? singular : plural}`;
  if (!showSubtotal || list.length === 0) return count;
  let inSum = 0n;
  let outSum = 0n;
  for (const r of list) {
    if (r.removed || r.review || NEUTRAL_KINDS.has(r.kind ?? "")) continue;
    const v = BigInt(r.amount);
    if (v > 0n) inSum += v;
    else if (v < 0n) outSum += -v;
  }
  if (outSum > 0n && inSum === 0n) return `${count} · ${money((-outSum).toString())}`;
  if (inSum > 0n && outSum === 0n) return `${count} · ${money(inSum.toString())}`;
  return count;
}

export function MovementsPanel({
  state,
  currency,
  hidden,
  reader,
  onRecord,
  refresh,
}: {
  month?: string;
  state: State;
  currency: Currency;
  hidden: boolean;
  reader: boolean;
  onRecord: () => void;
  refresh: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [refineOpen, setRefineOpen] = useState(false);
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [account, setAccount] = useState("");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [limit, setLimit] = useState(40);
  const [statsOpen, setStatsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  // Sincroniza ?filtro= e ?conta= (vindo de Mês / Nosso espaço → Contas).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const f = params.get("filtro") as MovementFilter | null;
    if (f && VALID_FILTERS.has(f)) {
      setFilter(f);
      if (f === "card" || f === "fixed" || f === "transfer") {
        setRefineOpen(true);
      }
    }
    const c = params.get("conta");
    if (c) {
      const matched = state.accounts.find((a) => a.id === c || a.name === c);
      if (matched) {
        setAccount(matched.name);
        setRefineOpen(true);
      }
    }
  }, [state.accounts]);

  type BtnState = "idle" | "loading" | "success" | "error";
  const [actionState, setActionState] = useState<Record<string, BtnState>>({});
  const FEEDBACK_HOLD_MS = 1400;

  type Categorizing = {
    row: Movement;
    bankId: string;
    suggestedKey: string;
    category: string;
    eventId?: string;
    tagId: string | null;
    tagName: string | null;
  };
  const [categorizing, setCategorizing] = useState<Categorizing | null>(null);
  const [fixingId, setFixingId] = useState<string | null>(null);

  const pendingMeta = useMemo(() => {
    const m = new Map<
      string,
      {
        version: number;
        suggestedKey: string;
        suggestedCategory: string;
        tagId: string | null;
        tagName: string | null;
      }
    >();
    for (const r of state.bankPending) {
      m.set("bankpending:" + r.id, {
        version: r.version,
        suggestedKey: r.suggested_key,
        suggestedCategory: r.suggested_category,
        tagId: r.tag_id,
        tagName: r.tag_name,
      });
    }
    return m;
  }, [state.bankPending]);

  async function runAction(
    action: () => Promise<void>,
    ok: string,
    onSuccess?: () => void,
    actionKey?: string,
  ) {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setActionNotice("");
    if (actionKey) setActionState((s) => ({ ...s, [actionKey]: "loading" }));
    try {
      await action();
      onSuccess?.();
      if (actionKey) {
        setActionState((s) => ({ ...s, [actionKey]: "success" }));
        setTimeout(
          () => setActionState((s) => ({ ...s, [actionKey]: "idle" })),
          FEEDBACK_HOLD_MS,
        );
      }
      await refresh();
      if (ok) setActionNotice(ok);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Tente novamente.");
      if (actionKey) {
        setActionState((s) => ({ ...s, [actionKey]: "error" }));
        setTimeout(
          () => setActionState((s) => ({ ...s, [actionKey]: "idle" })),
          FEEDBACK_HOLD_MS,
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const rows = useMemo<Movement[]>(() => movementRows(state), [state]);

  const kindAccounts = useMemo(
    () => state.accounts.map((a) => ({ id: a.id, name: a.name, kind: a.kind })),
    [state.accounts],
  );
  const pendingSides = useMemo(
    () =>
      state.bankPending.flatMap((p) =>
        p.local_account_id
          ? [
              {
                id: p.id,
                accountId: p.local_account_id,
                date: p.transaction_date,
                cents: BigInt(p.amount_cents),
              },
            ]
          : [],
      ),
    [state.bankPending],
  );

  const kindChoicesFor = (row: Movement): KindChoices => ({
    accounts: kindAccounts,
    categories: state.categories,
    purchases: rows
      .filter(
        (p) =>
          p.kind === "card_purchase" &&
          p.id.startsWith("event:") &&
          p.id !== row.id &&
          p.accountId === row.accountId &&
          !p.removed &&
          -BigInt(p.amount) >= BigInt(row.amount),
      )
      .map((p) => ({
        id: p.id.slice("event:".length),
        name: `${movementTitle(p)} · ${brDate(p.date)}`,
      })),
  });

  const changeKindBody = (row: Movement, d: AdjustDraft) => ({
    event_id: row.id.slice("event:".length),
    kind: d.kind,
    counter_account_id: needsCounter(d.kind) ? d.counterAccountId : null,
    counter_bank_transaction_id:
      needsCounter(d.kind) && d.counterAccountId
        ? otherSide(pendingSides, d.counterAccountId, row.date, BigInt(row.amount))
        : null,
    related_event_id: d.kind === "refund" ? d.relatedEventId : null,
    category_name: needsCategory(d.kind)
      ? (state.categories.find((c) => c.id === d.categoryId)?.name ?? null)
      : null,
  });

  const totals = useMemo(() => movementTotals(rows), [rows]);
  const { spent: outflowSpent, open: outflowOpen } = useMemo(
    () => outflowTotals(state),
    [state],
  );

  const filtered = useMemo(
    () => visibleMovements(rows, { query, filter, account, category, tag }),
    [rows, query, filter, account, category, tag],
  );

  const todayDate = today();
  const { futureRows, settledRows } = useMemo(() => {
    const isFuture = (row: Movement) =>
      row.scheduled === true || row.date > todayDate;
    const future = filtered
      .filter(isFuture)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const settled = filtered.filter((r) => !isFuture(r));
    return { futureRows: future, settledRows: settled };
  }, [filtered, todayDate]);

  const tagOptions = useMemo(
    () =>
      category
        ? [
            ...new Set(
              rows.flatMap((r) =>
                r.category === category && r.tag ? [r.tag] : [],
              ),
            ),
          ].sort((a, b) => a.localeCompare(b, "pt-BR"))
        : [],
    [rows, category],
  );
  const categories = useMemo(
    () =>
      [...new Set(rows.flatMap((r) => (r.category ? [r.category] : [])))].sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      ),
    [rows],
  );
  const colorByName = useMemo(
    () =>
      new Map(
        state.categories.map((c) => [c.name, c.color_index ?? null] as const),
      ),
    [state.categories],
  );
  const resolveCategoryColor = (
    name: string | null | undefined,
  ): string | undefined => {
    const key = name?.trim();
    if (!key) return undefined;
    const mapped = paletteCategoryColor(key, colorByName);
    if (mapped !== "var(--family-cat-none)") return mapped;
    let hash = 0;
    for (let i = 0; i < key.length; i++)
      hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    return `var(--family-cat-${(hash % 12) + 1})`;
  };
  const accounts = useMemo(
    () => [...new Set(rows.map((r) => r.account))].sort(),
    [rows],
  );
  const money = (amount: string) =>
    hidden ? "••••" : formatted(amount, currency);

  const futureGroups = groupByDate(futureRows);
  const settledGroups = groupByDate(settledRows.slice(0, limit));

  const isSpecificType =
    filter === "card" || filter === "fixed" || filter === "transfer";
  const primaryFilter: MovementFilter = isSpecificType ? "all" : filter;

  const typeOptions = filters.filter(
    ([value]) => value !== "review" || totals.review > 0 || filter === "review",
  );
  const pickType = (value: MovementFilter) => {
    setFilter(value);
    setLimit(40);
  };
  const clearAllFilters = () => {
    setQuery("");
    setAccount("");
    setCategory("");
    setTag("");
    setFilter("all");
    setLimit(40);
  };

  const refineCount = [
    account,
    category,
    tag,
    isSpecificType ? filter : "",
  ].filter(Boolean).length;
  const hasActiveFilters =
    filter !== "all" || refineCount > 0 || query.trim().length > 0;

  const activeFilterChips: { key: string; label: string; clear: () => void }[] =
    [];
  if (isSpecificType && SPECIFIC_FILTER_LABELS[filter]) {
    activeFilterChips.push({
      key: "type",
      label: SPECIFIC_FILTER_LABELS[filter]!,
      clear: () => setFilter("all"),
    });
  }
  if (account) {
    activeFilterChips.push({
      key: "account",
      label: `Conta: ${account}`,
      clear: () => setAccount(""),
    });
  }
  if (category) {
    activeFilterChips.push({
      key: "category",
      label: `Categoria: ${category}`,
      clear: () => {
        setCategory("");
        setTag("");
      },
    });
  }
  if (tag) {
    activeFilterChips.push({
      key: "tag",
      label: `Etiqueta: ${tag}`,
      clear: () => setTag(""),
    });
  }
  if (query.trim()) {
    activeFilterChips.push({
      key: "query",
      label: `Busca: "${query.trim()}"`,
      clear: () => setQuery(""),
    });
  }

  const openCategorizeFor = (row: Movement) => {
    if (reader || row.removed) return;
    const rowMeta = row.source === "bank" ? pendingMeta.get(row.id) : undefined;
    const isConfirmedEvent =
      row.id.startsWith("event:") && movementGroup(row) !== "transfer";
    if (rowMeta) {
      setCategorizing({
        row,
        bankId: row.id.slice("bankpending:".length),
        suggestedKey: rowMeta.suggestedKey,
        category: rowMeta.suggestedCategory,
        tagId: rowMeta.tagId,
        tagName: rowMeta.tagName,
      });
    } else if (isConfirmedEvent) {
      setCategorizing({
        row,
        bankId: "",
        suggestedKey: "",
        category: row.category ?? state.categories[0]?.name ?? "",
        eventId: row.id.slice("event:".length),
        tagId:
          state.events.find((ev) => "event:" + ev.id === row.id)?.tag_id ??
          null,
        tagName: row.tag ?? null,
      });
    }
  };

  const categorizeTarget: CategorizeTarget | null = categorizing
    ? {
        id: categorizing.row.id,
        bankId: categorizing.bankId,
        eventId: categorizing.eventId,
        title: movementTitle(categorizing.row),
        description: categorizing.row.description,
        amountFormatted: money(categorizing.row.amount),
        isIncome:
          BigInt(categorizing.row.amount) > 0n && !categorizing.row.cardLabel,
        dateLabel: brDate(categorizing.row.date),
        accountLabel:
          categorizing.row.cardLabel ?? categorizing.row.account,
        category: categorizing.category,
        suggestedKey: categorizing.suggestedKey,
        tagId: categorizing.tagId,
        tagName: categorizing.tagName,
        canMakeFixed: !reader && !!rowAction(categorizing.row),
      }
    : null;

  const renderRow = (row: Movement, future: boolean) => {
    const bankMeta =
      row.source === "bank" ? pendingMeta.get(row.id) : undefined;
    return (
      <MovementRow
        key={row.id}
        row={row}
        future={future}
        categoryColorValue={resolveCategoryColor(row.category)}
        categories={state.categories}
        reader={reader}
        busy={busy}
        error={actionError}
        hasBankMeta={!!bankMeta}
        fixingOpen={fixingId === row.id}
        onFixingClose={() => setFixingId(null)}
        money={money}
        kindChoices={kindChoicesFor(row)}
        actionState={actionState}
        onOpenCategorize={() => openCategorizeFor(row)}
        onReject={(note, close) =>
          void runAction(
            () =>
              bankMeta
                ? postApi("banks/review", {
                    id: row.id.slice("bankpending:".length),
                    version: bankMeta.version,
                    decision: "ignore",
                    note,
                  })
                : postApi("events/cancel", {
                    event_id: row.id.slice("event:".length),
                    reason: note,
                  }),
            "Movimento removido dos totais.",
            close,
            "reject:" + row.id,
          )
        }
        onChangeKind={(draft, close) =>
          void runAction(
            () => postApi("events/kind", changeKindBody(row, draft)),
            "Tipo corrigido.",
            close,
            "kind:" + row.id,
          )
        }
        onRestore={() =>
          void runAction(
            () =>
              postApi("events/restore", {
                event_id: row.id.slice("event:".length),
              }),
            "Movimento voltou a contar.",
            undefined,
            "restore:" + row.id,
          )
        }
        onRename={(name, close) =>
          void runAction(
            () =>
              postApi("events/rename", {
                event_id: row.id.slice("event:".length),
                name,
              }),
            name ? "Nome atualizado." : "Nome original restaurado.",
            close,
            "rename:" + row.id,
          )
        }
        onGoToReview={() => {
          setFilter("review");
          setLimit(40);
        }}
        refresh={refresh}
      />
    );
  };

  const typeFilter = (
    <>
      <div className="max-w-full @max-[36rem]:hidden">
        <Segmented
          size="sm"
          fill
          label="Tipo de movimento"
          value={primaryFilter}
          options={typeOptions.map(([value, label]) => ({
            value,
            label,
            badge: value === "review" ? totals.review : undefined,
          }))}
          onChange={pickType}
        />
      </div>
      <Select
        size="sm"
        className="@min-[36rem]:hidden"
        aria-label="Tipo de movimento"
        value={primaryFilter}
        onChange={(e) => pickType(e.target.value as MovementFilter)}
      >
        {typeOptions.map(([value, label]) => (
          <option key={value} value={value}>
            {value === "all"
              ? "Todos os tipos"
              : value === "review" && totals.review > 0
                ? `${label} (${totals.review})`
                : label}
          </option>
        ))}
      </Select>
    </>
  );

  const search = (
    <ExpandingSearch
      label="Buscar movimentos"
      placeholder="Buscar descrição, conta ou categoria"
      value={query}
      onChange={(value) => {
        setQuery(value);
        setLimit(40);
      }}
    />
  );

  const recordButton = (
    <Button
      type="button"
      variant="primary"
      size="sm"
      icon="plus"
      className="shrink-0"
      disabled={reader}
      onClick={onRecord}
    >
      Registrar
    </Button>
  );

  const refinements = (
    <div
      className={cx(
        "grid grid-cols-1 gap-2 sm:grid-cols-2",
        tagOptions.length > 0 ? "lg:grid-cols-4" : "lg:grid-cols-3",
      )}
    >
      <Select
        size="sm"
        aria-label="Tipo específico"
        value={isSpecificType ? filter : ""}
        onChange={(e) => {
          setFilter((e.target.value || "all") as MovementFilter);
          setLimit(40);
        }}
      >
        <option value="">Qualquer tipo</option>
        <option value="card">Compras no cartão</option>
        <option value="fixed">Contas fixas</option>
        <option value="transfer">Entre contas</option>
      </Select>
      <Select
        size="sm"
        aria-label="Filtrar por conta"
        value={account}
        onChange={(e) => {
          setAccount(e.target.value);
          setLimit(40);
        }}
      >
        <option value="">Todas as contas</option>
        {accounts.map((a) => (
          <option key={a}>{a}</option>
        ))}
      </Select>
      <Select
        size="sm"
        aria-label="Filtrar por categoria"
        value={category}
        onChange={(e) => {
          setCategory(e.target.value);
          setTag("");
          setLimit(40);
        }}
      >
        <option value="">Todas as categorias</option>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </Select>
      {tagOptions.length > 0 && (
        <Select
          size="sm"
          aria-label="Filtrar por etiqueta"
          value={tag}
          onChange={(e) => {
            setTag(e.target.value);
            setLimit(40);
          }}
        >
          <option value="">Todas as etiquetas</option>
          {tagOptions.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
      )}
    </div>
  );

  const futureMeta = summarizeSubtotal(
    futureRows,
    "agendado",
    "agendados",
    money,
    true,
  );
  const settledMeta = summarizeSubtotal(
    settledRows,
    "movimento",
    "movimentos",
    money,
    hasActiveFilters,
  );

  return (
    <div className="flex flex-col gap-5">
      <Stats label="Resumo dos movimentos confirmados">
        <Stat
          icon="in"
          tone="ok"
          title="Entradas"
          value={money(totals.income)}
          collapsible
          open={statsOpen}
          onOpenChange={setStatsOpen}
          rows={[
            { label: "Já entrou", value: money(totals.income) },
            ...(state.summary.income_expected.length > 0
              ? state.summary.income_expected.map((r) => ({
                  label:
                    "Previsto · " +
                    r.label +
                    (r.due_date ? ` · ${brDate(r.due_date).slice(0, 5)}` : ""),
                  value: money(r.cents),
                }))
              : [{ label: "Previsto", value: money("0") }]),
          ]}
        />
        <Stat
          icon="out"
          tone="danger"
          title="Saídas"
          value={money(state.summary.expense_cents)}
          collapsible
          open={statsOpen}
          onOpenChange={setStatsOpen}
          rows={[
            { label: "Já saiu", value: money(outflowSpent.toString()) },
            { label: "Previsto", value: money(outflowOpen.toString()) },
            ...(state.cardDueOtherMonth.count > 0 &&
            BigInt(state.cardDueOtherMonth.cents) > 0n
              ? [
                  {
                    label: "Compras de faturas anteriores",
                    value: money(state.cardDueOtherMonth.cents),
                  },
                ]
              : []),
          ]}
        />
      </Stats>

      {state.cardBudgetUnconfigured.length > 0 && (
        <Callout
          icon="💳"
          tone="warn"
          title="Compras de cartão no mês da compra"
        >
          Alguns cartões ainda não têm fechamento e vencimento informados. As
          compras deles aparecem no mês em que foram feitas, e podem mudar de
          mês quando você informar em Nosso espaço → Contas e cartões.
        </Callout>
      )}

      {actionError && (
        <p
          role="alert"
          className="m-0 rounded-xl border border-danger/25 bg-danger-bg px-4 py-3 text-sm font-medium text-danger"
        >
          {actionError}
        </p>
      )}
      {actionNotice && (
        <p
          role="status"
          className="m-0 rounded-xl border border-ok/25 bg-ok-bg px-4 py-3 text-sm font-medium text-ok"
        >
          {actionNotice}
        </p>
      )}

      {totals.review > 0 && filter !== "review" && (
        <Callout
          icon="?"
          tone="accent"
          title={`${totals.review} ${
            totals.review === 1
              ? "linha de extrato a conferir"
              : "linhas de extrato a conferir"
          }`}
          meta="Revise as linhas importadas antes de incluí-las nos totais."
        >
          <div className="mt-2">
            <Button
              type="button"
              variant="quiet"
              size="sm"
              onClick={() => {
                setFilter("review");
                setLimit(40);
              }}
            >
              Abrir A conferir
            </Button>
          </div>
        </Callout>
      )}

      <section aria-label="Buscar e filtrar movimentos">
        <Panel className="mb-0">
          <div className="@container flex flex-col gap-3">
            <div className="min-w-0">{typeFilter}</div>
            <div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="ui-btn inline-flex h-8.5 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[0.8125rem] font-medium text-muted transition-colors hover:bg-accent-soft hover:text-accent-ink aria-expanded:bg-accent-soft aria-expanded:text-accent-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  aria-expanded={refineOpen}
                  aria-controls="movements-refine"
                  onClick={() => setRefineOpen((v) => !v)}
                >
                  <span>Refinar</span>
                  {refineCount > 0 && (
                    <span className="ml-0.5 inline-grid min-w-4 place-items-center rounded-full bg-accent-soft px-1.5 py-0.5 font-numeric text-[0.6875rem] leading-none font-semibold text-accent-ink tabular-nums">
                      {refineCount}
                    </span>
                  )}
                  <Icon
                    name="down"
                    size={14}
                    className={cx(
                      "opacity-75 transition-transform duration-(--ds-dur)",
                      refineOpen && "rotate-180",
                    )}
                  />
                </button>
                {search}
                {recordButton}
              </div>
              <Collapse id="movements-refine" open={refineOpen}>
                <div className="pt-2.5">{refinements}</div>
              </Collapse>
              {hasActiveFilters && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
                  {activeFilterChips.map((chip) => (
                    <button
                      key={chip.key}
                      type="button"
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink transition-colors hover:border-accent/40 hover:bg-accent-soft/60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      onClick={() => {
                        chip.clear();
                        setLimit(40);
                      }}
                    >
                      <span>{chip.label}</span>
                      <span className="text-muted" aria-hidden="true">
                        ×
                      </span>
                    </button>
                  ))}
                  <Button
                    type="button"
                    variant="text"
                    size="sm"
                    onClick={clearAllFilters}
                  >
                    Limpar filtros
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Panel>
      </section>

      {futureRows.length > 0 && (
        <section
          aria-label="Movimentos agendados e próximos"
          className="flex flex-col gap-3 rounded-2xl border border-dashed border-border-strong bg-surface-2/35 p-5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="m-0 text-[0.9375rem] font-semibold tracking-tight text-ink">
                Agendados e próximos
              </h2>
              <p className="m-0 mt-0.5 text-xs text-muted">
                Saídas e entradas com data futura · ainda não debitadas
              </p>
            </div>
            <span className="font-numeric text-xs font-medium text-muted tabular-nums">
              {futureMeta}
            </span>
          </div>
          <div className="flex flex-col gap-3">
            {[...futureGroups].map(([date, entries]) => (
              <section key={date} aria-label={"Agendados de " + brDate(date)}>
                <h3 className="m-0 mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                  {dateHeading(date)}
                </h3>
                <div className="flex flex-col divide-y divide-border/80">
                  {entries.map((row) => renderRow(row, true))}
                </div>
              </section>
            ))}
          </div>
        </section>
      )}

      <Panel
        title={filter === "review" ? "A conferir" : "Histórico do mês"}
        meta={settledMeta}
        className="mb-0"
      >
        {settledRows.length === 0 && futureRows.length > 0 && (
          <p className="ds-caption py-2">
            Nenhum movimento efetivado neste filtro ainda.
          </p>
        )}

        {settledRows.length === 0 && futureRows.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            {filter === "review" ? (
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-ok-bg text-ok">
                <Icon name="check" size={18} />
              </span>
            ) : (
              <FamilyIcon name="movements" />
            )}
            <h3 className="m-0 text-sm font-semibold text-ink">
              {filter === "review"
                ? "Tudo conferido neste mês"
                : "Nenhum movimento por aqui"}
            </h3>
            <p className="ds-caption max-w-md">
              {filter === "review"
                ? "Não há linhas de extrato importado aguardando conferência."
                : filter === "fixed" && rows.length > 0
                  ? "Nenhum movimento de conta fixa por aqui. Gastos ligados a uma conta fixa aparecem neste filtro."
                  : rows.length
                    ? "Tente outra busca ou retire os filtros."
                    : "Os registros deste mês vão aparecer aqui."}
            </p>
            {hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={clearAllFilters}>
                {filter === "review"
                  ? "Ver todos os movimentos"
                  : "Limpar filtros"}
              </Button>
            ) : null}
          </div>
        )}

        {[...settledGroups].map(([date, entries]) => (
          <section key={date} aria-label={"Movimentos de " + brDate(date)}>
            <h3 className="m-0 mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
              {dateHeading(date)}
            </h3>
            <div className="flex flex-col divide-y divide-border">
              {entries.map((row) => renderRow(row, false))}
            </div>
          </section>
        ))}
        {settledRows.length > limit && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setLimit((value) => value + 40)}
          >
            Ver mais {Math.min(40, settledRows.length - limit)} movimentos
          </Button>
        )}
      </Panel>

      <p className="ds-caption px-1 text-xs leading-relaxed">
        Toque em uma categoria para trocar rápido, ou toque na linha para ver
        detalhes e ações. Os dois lados de transferências podem aparecer nas
        contas de origem e destino; quando vinculados, representam uma única
        operação.
      </p>

      <CategorizeDialog
        open={!!categorizing}
        target={categorizeTarget}
        categories={state.categories}
        busy={busy}
        error={actionError}
        saveState={actionState["categorize"]}
        onClose={() => setCategorizing(null)}
        onMakeFixed={
          categorizing
            ? () => {
                const targetId = categorizing.row.id;
                setCategorizing(null);
                setFixingId(targetId);
              }
            : undefined
        }
        onCreateTag={(categoryId, name) =>
          postApiJson<{ id: string; name: string }>("categories/tags", {
            category_id: categoryId,
            name,
          })
        }
        onSubmit={({ category: chosenCat, tagId: chosenTagId, tagName: chosenTagName, learnKey }) => {
          if (!categorizing) return;
          const c = categorizing;
          void runAction(
            () =>
              c.eventId
                ? postApi("events/categorize", {
                    event_id: c.eventId,
                    category_name: chosenCat,
                    learn_match_text: learnKey.length >= 3 ? learnKey : null,
                    tag_id: chosenTagId,
                  })
                : (async () => {
                    await postApi("banks/learn-category", {
                      match_text: learnKey,
                      category_name: chosenCat,
                    });
                    const before = pendingMeta.get(c.row.id)?.tagId ?? null;
                    if (chosenTagId !== before)
                      await postApi("banks/tag", {
                        bank_transaction_id: c.bankId,
                        tag_id: chosenTagId,
                      });
                  })(),
            c.eventId
              ? learnKey.length >= 3
                ? `Categorizado em ${chosenCat}${chosenTagId && chosenTagName ? ` · ${chosenTagName}` : ""}. Vou lembrar de "${learnKey}".`
                : `Categorizado em ${chosenCat}${chosenTagId && chosenTagName ? ` · ${chosenTagName}` : ""}.`
              : `Categorizado em ${chosenCat}${chosenTagId && chosenTagName ? ` · ${chosenTagName}` : ""}. Vou lembrar de "${learnKey}".`,
            () => setCategorizing(null),
            "categorize",
          );
        }}
      />
    </div>
  );
}
