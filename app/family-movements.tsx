"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { readState } from "../src/server/state.ts";
import { formatted, brDate } from "../src/domain/format.ts";
import type { Currency } from "../src/domain/finance.ts";
import {
  movementGroup,
  movementTotals,
  visibleMovements,
  type Movement,
  type MovementFilter,
} from "../src/domain/movements.ts";
import { categoryColor } from "../src/domain/category-color.ts";
import { CategoryIcon } from "./family-categories";
import { FamilyIcon } from "./family-extras";
import { Button } from "./button";
import { CategoryFixedToggle } from "./category-fixed-toggle.tsx";

const filters: [MovementFilter, string][] = [
  ["all", "Todos"],
  ["income", "Entradas"],
  ["expense", "Gastos"],
  ["transfer", "Entre contas"],
  ["card", "Cartão"],
  ["fixed", "Fixas"],
  ["review", "A conferir"],
];
const labels: Record<string, string> = {
  income: "Entrada",
  expense: "Gasto",
  transfer: "Entre nossas contas",
  fx: "Câmbio",
  card_purchase: "Compra no crédito",
  card_payment: "Pagamento de fatura",
  fee: "Tarifa",
  investment_buy: "Investimento",
  investment_sell: "Resgate",
  yield: "Rendimento",
  refund: "Reembolso",
};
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
    throw new Error(data.error || "Não foi possível concluir. Tente novamente.");
  return data as T;
}
async function postApi(path: string, body: unknown): Promise<void> {
  await postApiJson<unknown>(path, body);
}
export function MovementsPanel({
  state,
  currency,
  month,
  hidden,
  reader,
  onRecord,
  refresh,
}: {
  state: State;
  currency: Currency;
  month: string;
  hidden: boolean;
  reader: boolean;
  onRecord: () => void;
  refresh: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [account, setAccount] = useState("");
  const [limit, setLimit] = useState(40);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  // Estado visual por botão (chave livre): loading enquanto roda, success/error
  // ao fim. As ações são locais (PGlite) e respondem num piscar, então o
  // success/error é SEGURADO por um tempo mínimo para ser visível (evita o
  // "blink"); o chamador volta ao idle depois desse hold.
  type BtnState = "idle" | "loading" | "success" | "error";
  const [actionState, setActionState] = useState<Record<string, BtnState>>({});
  const FEEDBACK_HOLD_MS = 1400;
  // Categorização via modal: a transação sendo categorizada (ou null). O ícone
  // de categoria de um gasto do banco abre este modal; nada de campos inline.
  // eventId presente => recategorizar um movimento JÁ CONFIRMADO (chama
  // events/categorize com o event_id). Ausente => fluxo do banco pendente
  // (banks/learn-category pela chave de texto). "Lembrar deste texto" é
  // obrigatório no banco e opcional no evento confirmado.
  type Categorizing = {
    id: string;
    bankId: string;
    version: number;
    description: string;
    key: string;
    category: string;
    eventId?: string;
  };
  const [categorizing, setCategorizing] = useState<Categorizing | null>(null);
  const categoryDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (categorizing) categoryDialog.current?.showModal();
    else categoryDialog.current?.close();
  }, [categorizing]);
  // Map "bankpending:<id>" -> meta para as ações inline (versão, grupo, bloqueio
  // e a sugestão de aprendizado: chave + categoria para o card confirmar).
  const pendingMeta = useMemo(() => {
    const m = new Map<
      string,
      {
        version: number;
        group: string | null;
        blocked: boolean;
        suggestedKey: string;
        suggestedCategory: string;
        categoryStrong: boolean;
      }
    >();
    for (const r of state.bankPending)
      m.set("bankpending:" + r.id, {
        version: r.version,
        group: r.group,
        blocked: r.blocked,
        suggestedKey: r.suggested_key,
        suggestedCategory: r.suggested_category,
        categoryStrong: r.category_strong,
      });
    return m;
  }, [state.bankPending]);
  // Há despesa/entrada simples de conta corrente pendente do banco? Só então
  // o lote "Confirmar simples do mês" faz sentido (mesma regra do backend).
  const batchEligible = useMemo(
    () =>
      state.bankPending.some(
        (r) => !r.blocked && (r.group === "income" || r.group === "expense"),
      ),
    [state.bankPending],
  );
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
    if (actionKey)
      setActionState((s) => ({ ...s, [actionKey]: "loading" }));
    try {
      await action();
      // Feedback local antes do refresh (que pode remontar/recolher o card).
      onSuccess?.();
      if (actionKey) {
        setActionState((s) => ({ ...s, [actionKey]: "success" }));
        // Segura o success por um tempo mínimo e então volta ao idle: as ações
        // locais respondem num piscar; sem o hold o ✓ sumiria antes de ser visto.
        setTimeout(
          () =>
            setActionState((s) => ({ ...s, [actionKey]: "idle" })),
          FEEDBACK_HOLD_MS,
        );
      }
      await refresh();
      // ok === "" => a ação já definiu a própria mensagem (ex.: lote com contagem).
      if (ok) setActionNotice(ok);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Tente novamente.");
      if (actionKey) {
        setActionState((s) => ({ ...s, [actionKey]: "error" }));
        setTimeout(
          () =>
            setActionState((s) => ({ ...s, [actionKey]: "idle" })),
          FEEDBACK_HOLD_MS,
        );
      }
    } finally {
      setBusy(false);
    }
  }
  const rows = useMemo<Movement[]>(
    () => [
      ...state.events.map((e) => ({
        id: "event:" + e.id,
        date: e.transaction_date,
        description: e.description,
        account: e.account_name,
        category: e.category_name,
        amount: e.amount_cents,
        kind: e.kind,
        review: false,
        duplicate: false,
      })),
      ...state.bankRows
        .filter((r) => !r.recorded)
        .map((r) => ({
          id: "bank:" + r.id,
          date: r.transaction_date,
          description: r.description,
          account: r.account_name,
          category: r.category_name,
          amount: r.amount_cents,
          kind: r.event_kind,
          review: true,
          duplicate: r.duplicate_hint,
          source: "import" as const,
        })),
      ...state.bankPending.map((r) => ({
        id: "bankpending:" + r.id,
        date: r.transaction_date,
        description: r.description,
        account: r.account_name,
        // Tudo que já conta nos totais sem aprovação mostra a categoria
        // resolvida (regra aprendida -> regex) no ícone: gasto/entrada de conta
        // corrente, saída automática (autospend) e compra de cartão. Após
        // "Lembrar"/corrigir, o refresh traz a categoria nova. Não altera o
        // kind nem os totais; só pinta e desenha o ícone certo em vez da seta.
        // Ambíguos (transferência, fatura, duplicata) não têm categoria própria.
        category:
          r.autospend ||
          r.account_kind === "card" ||
          r.group === "income" ||
          r.group === "expense"
            ? r.suggested_category
            : null,
        // PIX de saída auto-contado (agendado ou enviado): já conta como gasto
        // do mês e não pede aprovação, então é tratado como "expense" fora da
        // fila "A conferir". O selo só aparece no agendado (scheduled).
        amount: r.amount_cents,
        // Compra de cartão fica com kind=null de propósito: o gasto já é
        // somado no orçamento pelo vencimento da fatura (state.ts), então NÃO
        // pode entrar nos totais da timeline (movementTotals ignora kind
        // desconhecido) — senão contaria dobrado. O filtro "card" vem do
        // cardLabel, não do kind (ver movementGroup).
        // Pagamento de fatura (grupo "card" numa conta não-cartão) vira
        // card_payment: economicEffect o deixa fora dos totais (a saída real é
        // a competência das compras, somada no state.ts) e sai da fila.
        kind: r.autospend
          ? "expense"
          : r.account_kind === "card"
            ? null
            : r.group === "card"
              ? "card_payment"
              : r.group === "income"
                ? "income"
                : r.group === "expense"
                  ? "expense"
                  : null,
        // O que já aconteceu entra nos totais sem aprovação: gasto/entrada de
        // conta corrente (income/expense), saída automática (autospend),
        // compra de cartão e pagamento de fatura NÃO ficam na fila "A conferir".
        // Só os AMBÍGUOS que ficam fora do total continuam marcados para
        // conferir: duplicata (contar em dobro estraga o número) e o que a
        // análise não classificou (transfer sem par, unclear). O ajuste de
        // categoria/finalidade é sempre possível no card, não é um portão.
        review:
          !r.autospend &&
          r.account_kind !== "card" &&
          r.group !== "card" &&
          r.group !== "income" &&
          r.group !== "expense",
        duplicate: r.duplicate,
        source: "bank" as const,
        blocked:
          r.autospend ||
          r.account_kind === "card" ||
          r.group === "card" ||
          r.group === "income" ||
          r.group === "expense"
            ? false
            : r.blocked,
        cardLabel: r.account_kind === "card" ? r.account_name : undefined,
        scheduled: r.scheduled,
      })),
    ],
    [state.events, state.bankRows, state.bankPending],
  );
  const totals = useMemo(() => movementTotals(rows), [rows]);
  const fixedCategories = useMemo(
    () => new Set(state.categories.filter((c) => c.fixed).map((c) => c.name)),
    [state.categories],
  );
  const filtered = useMemo(
    () => visibleMovements(rows, query, filter, account, fixedCategories),
    [rows, query, filter, account, fixedCategories],
  );
  const accounts = useMemo(
    () => [...new Set(rows.map((r) => r.account))].sort(),
    [rows],
  );
  const money = (amount: string) =>
    hidden ? "••••" : formatted(amount, currency);
  const groups = new Map<string, Movement[]>();
  for (const row of filtered.slice(0, limit))
    groups.set(row.date, [...(groups.get(row.date) ?? []), row]);
  return (
    <div className="movements-panel">
      <section
        className="movement-overview"
        aria-label="Resumo dos movimentos confirmados"
      >
        <div>
          <span
            className="movement-symbol"
            data-tone="income"
            aria-hidden="true"
          >
            ↙
          </span>
          <small>Entradas</small>
          <strong>{money(totals.income)}</strong>
        </div>
        <div>
          <span
            className="movement-symbol"
            data-tone="expense"
            aria-hidden="true"
          >
            ↗
          </span>
          <small>Gastos</small>
          <strong>{money(totals.expense)}</strong>
        </div>
        <p>
          Totais confirmados do mês. Transferências e pagamentos de fatura não
          são novos gastos; movimentos a conferir ficam fora dos totais.
        </p>
      </section>
      {state.cardDueOtherMonth.count > 0 && (
        <details className="movement-card-due">
          <summary>
            Aqui os valores seguem a data da compra. O orçamento do mês usa o
            mês de vencimento da fatura do cartão, e por isso considera{" "}
            <strong>{money(state.cardDueOtherMonth.cents)}</strong> de{" "}
            {state.cardDueOtherMonth.count} compra(s) feita(s) antes que vencem
            este mês.
          </summary>
          <ul>
            {state.cardDueOtherMonth.items.map((c, i) => (
              <li key={i}>
                <span className="movement-card-due-info">
                  <span className="movement-card-due-desc">
                    {c.description}
                  </span>
                  <small>
                    {brDate(c.transaction_date)} · {c.category}
                  </small>
                </span>
                <span className="movement-card-due-value">
                  {money(c.amount_cents)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {state.cardBudgetUnconfigured.length > 0 && (
        <aside className="movement-card-unconfigured" role="note">
          <strong>Compras de cartão no mês da compra</strong>
          <small>
            Alguns cartões ainda não têm fechamento e vencimento informados. As
            compras deles aparecem no mês em que foram feitas, e podem mudar de
            mês quando você informar. Informe em Perfil, Bancos.
          </small>
        </aside>
      )}
      {actionError && (
        <p role="alert" className="family-error">
          {actionError}
        </p>
      )}
      {actionNotice && (
        <p role="status" className="family-notice">
          {actionNotice}
        </p>
      )}
      {totals.review > 0 && (
        <aside className="movement-review">
          <span>
            <strong>{totals.review} a conferir</strong>
            <small>Guardados para revisão, sem confirmar lançamentos.</small>
          </span>
          <div className="movement-review-actions">
            <button
              type="button"
              onClick={() => {
                setFilter("review");
                setLimit(40);
              }}
            >
              Ver
            </button>
            {!reader && batchEligible && (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() =>
                    void runAction(async () => {
                    const r = await postApiJson<{
                      recorded: number;
                      skipped: number;
                      eligible: number;
                    }>("banks/review-batch", { month, currency });
                    setActionNotice(
                      r.eligible === 0
                        ? "Nenhuma despesa ou entrada simples de conta corrente neste mês. Cartão, transferências e possíveis repetições seguem na conferência individual."
                        : `Registrados ${r.recorded} movimento(s) simples do mês, sem categoria. ${r.skipped} seguem na conferência individual. Cartão, transferências e possíveis repetições não entram neste lote.`,
                    );
                  }, "")
                }
              >
                Confirmar simples do mês
              </button>
            )}
          </div>
        </aside>
      )}
      <section
        className="movement-tools"
        aria-label="Buscar e filtrar movimentos"
      >
        <div className="movement-search-row">
          <label>
            <span className="sr-only">Buscar movimentos</span>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(40);
              }}
              placeholder="Buscar descrição, conta ou categoria"
            />
          </label>
          <button
            type="button"
            className="primary movement-add"
            disabled={reader}
            onClick={onRecord}
            aria-label="Registrar movimento"
          >
            ＋
          </button>
        </div>
        <div
          className="movement-chips"
          role="group"
          aria-label="Tipo de movimento"
        >
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setLimit(40);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <details className="movement-account-filter">
          <summary>Filtrar por conta{account ? " · " + account : ""}</summary>
          <label>
            Conta
            <select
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
            </select>
          </label>
        </details>
      </section>
      <div className="movement-history-heading">
        <h2>Histórico do mês</h2>
        <span>
          {filtered.length} {filtered.length === 1 ? "movimento" : "movimentos"}
        </span>
      </div>
      {filtered.length === 0 && (
        <section className="family-card movement-empty">
          <FamilyIcon name="movements" />
          <h3>Nenhum movimento por aqui</h3>
          <p>
            {filter === "fixed" && fixedCategories.size === 0
              ? "Nenhuma categoria está marcada como fixa. Ao escolher a categoria de um movimento, ligue “É fixa”."
              : rows.length
                ? "Tente outra busca ou retire os filtros."
                : "Os registros deste mês vão aparecer aqui."}
          </p>
          {rows.length > 0 && (
            <button
              onClick={() => {
                setQuery("");
                setAccount("");
                setFilter("all");
              }}
            >
              Limpar filtros
            </button>
          )}
        </section>
      )}
      {[...groups].map(([date, entries]) => (
        <section
          className="movement-day"
          key={date}
          aria-label={"Movimentos de " + brDate(date)}
        >
          <h3>
            {new Intl.DateTimeFormat("pt-BR", {
              day: "numeric",
              month: "long",
              timeZone: "UTC",
            }).format(new Date(date + "T12:00:00Z"))}
          </h3>
          <div className="movement-day-list">
            {entries.map((row) => {
              const type = movementGroup(row);
              const neutral = [
                "transfer",
                "fx",
                "card_payment",
                "investment_buy",
                "investment_sell",
              ].includes(row.kind ?? "");
              const amount = BigInt(row.amount);
              // Ícone de categoria é o gatilho do modal de categorização: vale
              // para gasto do banco (PIX autospend ou pendente), com ou sem
              // categoria. Reader não categoriza.
              const rowMeta =
                row.source === "bank" ? pendingMeta.get(row.id) : undefined;
              // Qualquer movimento do banco (categorizado ou não, bloqueado,
              // cartão) OU qualquer evento JÁ CONFIRMADO (débito, crédito,
              // estorno, compra de cartão...) pode ter a categoria editada.
              // Transferências entre contas não têm categoria própria.
              const isConfirmedEvent =
                row.id.startsWith("event:") && type !== "transfer";
              const canReopenCategory =
                !reader && (!!rowMeta || isConfirmedEvent);
              const openCategorize = () => {
                if (rowMeta)
                  setCategorizing({
                    id: row.id,
                    bankId: row.id.slice("bankpending:".length),
                    version: rowMeta.version,
                    description: row.description,
                    key: rowMeta.suggestedKey,
                    category: rowMeta.suggestedCategory,
                  });
                else if (isConfirmedEvent)
                  setCategorizing({
                    id: row.id,
                    bankId: "",
                    version: 0,
                    description: row.description,
                    key: "",
                    category: row.category ?? state.categories[0]?.name ?? "",
                    eventId: row.id.slice("event:".length),
                  });
              };
              return (
                <details className="movement-entry" key={row.id}>
                  <summary>
                    <span
                      className="movement-symbol"
                      data-tone={
                        type !== "transfer" && !row.review && row.category
                          ? "category"
                          : row.review
                            ? "review"
                            : neutral
                              ? "neutral"
                              : amount > 0n
                                ? "income"
                                : "expense"
                      }
                      style={
                        type !== "transfer" && !row.review && row.category
                          ? ({
                              "--cat": categoryColor(row.category),
                            } as CSSProperties)
                          : undefined
                      }
                      role={canReopenCategory ? "button" : undefined}
                      tabIndex={canReopenCategory ? 0 : undefined}
                      title={
                        canReopenCategory ? "Corrigir categoria" : undefined
                      }
                      data-editable={canReopenCategory || undefined}
                      onClick={
                        canReopenCategory
                          ? (e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              openCategorize();
                            }
                          : undefined
                      }
                      onKeyDown={
                        canReopenCategory
                          ? (e) => {
                              if (e.key !== "Enter" && e.key !== " ") return;
                              e.preventDefault();
                              openCategorize();
                            }
                          : undefined
                      }
                    >
                      {type === "transfer" ? (
                        <FamilyIcon name="movements" />
                      ) : row.review ? (
                        <span aria-hidden="true">?</span>
                      ) : row.category ? (
                        <CategoryIcon name={row.category} />
                      ) : (
                        <span aria-hidden="true">
                          {neutral ? "↔" : amount > 0n ? "↙" : "↗"}
                        </span>
                      )}
                    </span>
                    <span className="movement-entry-name">
                      <strong>{row.description}</strong>
                      <small>
                        {row.scheduled ? (
                          <span className="movement-scheduled-badge">
                            Agendado · ainda não debitado
                          </span>
                        ) : row.cardLabel ? (
                          <span className="movement-card-badge">
                            {row.cardLabel}
                          </span>
                        ) : (
                          row.account
                        )}
                      </small>
                      {row.review && (
                        <em>
                          {row.cardLabel
                            ? "No cartão · entra na fatura"
                            : row.blocked
                              ? "Ainda não saiu da conta · aguardando o banco"
                              : row.duplicate
                                ? "Possível repetição · a conferir"
                                : row.source === "bank"
                                  ? "Do banco · a conferir"
                                  : "A conferir"}
                        </em>
                      )}
                    </span>
                    <strong
                      className="movement-amount"
                      data-tone={
                        row.review || neutral
                          ? "neutral"
                          : amount > 0n
                            ? "income"
                            : "expense"
                      }
                    >
                      {money(row.amount)}
                    </strong>
                  </summary>
                  <dl className="movement-entry-detail">
                    <div>
                      <dt>Tipo</dt>
                      <dd>
                        {row.review
                          ? "Finalidade a confirmar"
                          : (labels[row.kind ?? ""] ?? "Movimento")}
                      </dd>
                    </div>
                    <div>
                      <dt>Categoria</dt>
                      <dd>{row.category ?? "Sem categoria"}</dd>
                    </div>
                    <div>
                      <dt>Data</dt>
                      <dd>{brDate(row.date)}</dd>
                    </div>
                    <div>
                      <dt>Situação</dt>
                      <dd>
                        {row.scheduled
                          ? "Agendado · já conta como gasto do mês"
                          : row.cardLabel
                            ? "Compra no cartão · já entra na fatura"
                            : row.blocked
                            ? "Ainda vai acontecer · aguardando o banco confirmar"
                            : row.review
                              ? "Em revisão · fora dos totais"
                              : "Confirmado"}
                      </dd>
                    </div>
                  </dl>
                  {!reader &&
                    row.source === "bank" &&
                    !row.blocked &&
                    (() => {
                      const meta = pendingMeta.get(row.id);
                      if (!meta) return null;
                      const bankId = row.id.slice("bankpending:".length);
                      const isEntrada = meta.group === "income";
                      return (
                        <div className="movement-bank-actions">
                          {row.scheduled ? (
                            <p className="fine">
                              Saída agendada no banco; já entra nos gastos deste
                              mês. Toque no ícone para mudar a categoria, ou use
                              Rejeitar se cancelou o agendamento.
                            </p>
                          ) : !row.review ? (
                            <p className="fine">
                              {isEntrada
                                ? "Entrada já incluída nos totais deste mês. Toque no ícone para mudar a categoria, ou use Rejeitar se não for uma entrada da família."
                                : "Gasto já incluído nos totais deste mês. Toque no ícone para mudar a categoria, ou use Rejeitar se não for um gasto."}
                            </p>
                          ) : (
                            <p className="fine">
                              Este movimento precisa de mais informação
                              (contrapartida, categoria ou vínculo). Conclua em
                              Perfil → Bancos → Movimentos para conferir.
                            </p>
                          )}
                          <details className="movement-reject">
                            <summary>Rejeitar</summary>
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                const note = String(
                                  new FormData(e.currentTarget).get("note") ??
                                    "",
                                );
                                void runAction(
                                  () =>
                                    postApi("banks/review", {
                                      id: bankId,
                                      version: meta.version,
                                      decision: "ignore",
                                      note,
                                    }),
                                  "Movimento deixado fora dos totais.",
                                  undefined,
                                  "reject:" + row.id,
                                );
                              }}
                            >
                              <label>
                                Por que deixar fora dos totais?
                                <input
                                  name="note"
                                  required
                                  minLength={8}
                                  maxLength={1000}
                                  placeholder="Ex.: não é um gasto da família"
                                />
                              </label>
                              <Button
                                type="submit"
                                variant="primary"
                                state={actionState["reject:" + row.id]}
                                busyLabel="Rejeitando…"
                              >
                                Confirmar rejeição
                              </Button>
                            </form>
                          </details>
                        </div>
                      );
                    })()}
                </details>
              );
            })}
          </div>
        </section>
      ))}
      {filtered.length > limit && (
        <button
          className="movement-more"
          onClick={() => setLimit((value) => value + 40)}
        >
          Ver mais {Math.min(40, filtered.length - limit)} movimentos
        </button>
      )}
      <p className="family-footnote">
        Toque em um movimento para ver os detalhes. Os dois lados de
        transferências podem aparecer nas contas de origem e destino; quando
        vinculados, representam uma única operação.
      </p>
      <dialog
        ref={categoryDialog}
        className="family-dialog"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else setCategorizing(null);
        }}
        onClose={() => setCategorizing(null)}
        aria-labelledby="movement-category-title"
      >
        {categorizing && (
          <>
            <div className="family-section">
              <h2 id="movement-category-title">Categorizar transação</h2>
              <button
                aria-label="Fechar"
                disabled={busy}
                onClick={() => setCategorizing(null)}
              >
                ✕
              </button>
            </div>
            <form
              className="movement-category-form"
              onSubmit={(e) => {
                e.preventDefault();
                const c = categorizing;
                const learn = c.key.trim();
                void runAction(
                  () =>
                    c.eventId
                      ? postApi("events/categorize", {
                          event_id: c.eventId,
                          category_name: c.category,
                          learn_match_text: learn.length >= 3 ? learn : null,
                        })
                      : postApi("banks/learn-category", {
                          match_text: c.key,
                          category_name: c.category,
                        }),
                  c.eventId
                    ? learn.length >= 3
                      ? `Categorizado em ${c.category}. Vou lembrar de "${learn}".`
                      : `Categorizado em ${c.category}.`
                    : `Categorizado em ${c.category}. Vou lembrar de "${c.key}".`,
                  () => setCategorizing(null),
                  "categorize",
                );
              }}
            >
              <p className="movement-category-desc">{categorizing.description}</p>
              <label>
                Categoria
                <select
                  value={categorizing.category}
                  onChange={(e) =>
                    setCategorizing((c) =>
                      c ? { ...c, category: e.target.value } : c,
                    )
                  }
                >
                  {[
                    ...new Set([
                      categorizing.category,
                      ...state.categories.map((c) => c.name),
                    ]),
                  ].map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {(() => {
                const chosen = state.categories.find(
                  (c) => c.name === categorizing.category,
                );
                return chosen ? (
                  <CategoryFixedToggle
                    key={chosen.id}
                    category={chosen}
                    onChanged={() => void refresh()}
                  />
                ) : null;
              })()}
              <label>
                {categorizing.eventId
                  ? "Lembrar deste texto nessa categoria (opcional)"
                  : "Lembrar deste texto nessa categoria"}
                <input
                  value={categorizing.key}
                  minLength={categorizing.eventId ? undefined : 3}
                  maxLength={120}
                  required={!categorizing.eventId}
                  placeholder={
                    categorizing.eventId ? "Deixe em branco para só este" : undefined
                  }
                  onChange={(e) =>
                    setCategorizing((c) =>
                      c ? { ...c, key: e.target.value } : c,
                    )
                  }
                />
                <small className="movement-category-hint">
                  {categorizing.eventId
                    ? "Preenchido, toda transação com este texto vai para essa categoria. Em branco, muda só este movimento."
                    : "Toda transação com este texto na descrição vai para essa categoria."}
                </small>
              </label>
              <Button
                type="submit"
                variant="primary"
                state={actionState["categorize"]}
                busyLabel="Salvando…"
                successLabel="Salvo ✓"
              >
                Salvar categoria
              </Button>
            </form>
          </>
        )}
      </dialog>
    </div>
  );
}
