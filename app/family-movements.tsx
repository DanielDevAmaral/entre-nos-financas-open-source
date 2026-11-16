"use client";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { readState } from "../src/server/state.ts";
import { formatted, brDate } from "../src/domain/format.ts";
import type { Currency } from "../src/domain/finance.ts";
import {
  bankMovement,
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
import { MovementRowActions } from "./movements/row-actions";
import { rowAction } from "./fixed/fixed-row-model.ts";
import { Collapsible } from "./collapsible";
import { Field } from "./field";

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
    throw new Error(
      data.error || "Não foi possível concluir. Tente novamente.",
    );
  return data as T;
}
async function postApi(path: string, body: unknown): Promise<void> {
  await postApiJson<unknown>(path, body);
}
export function MovementsPanel({
  state,
  currency,
  hidden,
  reader,
  onRecord,
  refresh,
}: {
  state: State;
  currency: Currency;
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
  // Linha cujo "Tornar conta fixa" foi aberto pelo diálogo de categoria.
  const [fixingId, setFixingId] = useState<string | null>(null);
  const categoryDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (categorizing) categoryDialog.current?.showModal();
    else categoryDialog.current?.close();
  }, [categorizing]);
  // Map "bankpending:<id>" -> meta para as ações inline (versão, grupo e a
  // sugestão de aprendizado: chave + categoria para o card confirmar).
  const pendingMeta = useMemo(() => {
    const m = new Map<
      string,
      {
        version: number;
        group: string | null;
        suggestedKey: string;
        suggestedCategory: string;
        categoryStrong: boolean;
      }
    >();
    for (const r of state.bankPending)
      m.set("bankpending:" + r.id, {
        version: r.version,
        group: r.group,
        suggestedKey: r.suggested_key,
        suggestedCategory: r.suggested_category,
        categoryStrong: r.category_strong,
      });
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
      // Feedback local antes do refresh (que pode remontar/recolher o card).
      onSuccess?.();
      if (actionKey) {
        setActionState((s) => ({ ...s, [actionKey]: "success" }));
        // Segura o success por um tempo mínimo e então volta ao idle: as ações
        // locais respondem num piscar; sem o hold o ✓ sumiria antes de ser visto.
        setTimeout(
          () => setActionState((s) => ({ ...s, [actionKey]: "idle" })),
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
          () => setActionState((s) => ({ ...s, [actionKey]: "idle" })),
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
        fixed: e.fixed,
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
      // Movimentos do banco contam sozinhos (bankMovement); repetições de um
      // lançamento existente já estão nele e não aparecem de novo.
      ...state.bankPending.flatMap((r) => bankMovement(r) ?? []),
    ],
    [state.events, state.bankRows, state.bankPending],
  );
  const totals = useMemo(() => movementTotals(rows), [rows]);
  const filtered = useMemo(
    () => visibleMovements(rows, query, filter, account),
    [rows, query, filter, account],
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
          <ul className="movement-spent-split">
            {BigInt(totals.income) !== 0n &&
              BigInt(state.summary.income_expected_cents) !== 0n && (
                <li>
                  <span>Já entrou</span>
                  <b>{money(totals.income)}</b>
                </li>
              )}
            {state.summary.income_expected.map((r, i) => (
              <li key={i}>
                <span>
                  Previsto · {r.label}
                  {r.due_date ? ` · ${brDate(r.due_date).slice(0, 5)}` : ""}
                </span>
                <b>{money(r.cents)}</b>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <span
            className="movement-symbol"
            data-tone="expense"
            aria-hidden="true"
          >
            ↗
          </span>
          <small>Já gastou</small>
          <strong>{money(state.summary.expense_cents)}</strong>
          <ul className="movement-spent-split">
            {[
              ["Saiu da conta", state.summary.expense_left_cents],
              ["Agendado", state.summary.expense_scheduled_cents],
              [
                "No cartão, sai ao pagar a fatura",
                state.summary.expense_card_cents,
              ],
            ]
              .filter(([, cents]) => BigInt(cents) !== 0n)
              .map(([label, cents]) => (
                <li key={label}>
                  <span>{label}</span>
                  <b>{money(cents)}</b>
                </li>
              ))}
          </ul>
        </div>
      </section>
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
        <p role="alert" className="family-error alert alert-soft alert-error">
          {actionError}
        </p>
      )}
      {actionNotice && (
        <p role="status" className="family-notice alert alert-soft alert-success">
          {actionNotice}
        </p>
      )}
      {totals.review > 0 && (
        <aside className="movement-review alert alert-soft alert-warning">
          <span>
            <strong>{totals.review} a conferir</strong>
            <small>Linhas de extratos importados, ainda fora dos totais.</small>
          </span>
          <div className="movement-review-actions">
            <Button
              type="button"
              onClick={() => {
                setFilter("review");
                setLimit(40);
              }}
            >
              Ver
            </Button>
          </div>
        </aside>
      )}
      <section
        className="movement-tools"
        aria-label="Buscar e filtrar movimentos"
      >
        <div className="movement-search-row">
          <Field label={<span className="sr-only">Buscar movimentos</span>}>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(40);
              }}
              placeholder="Buscar descrição, conta ou categoria"
            />
          </Field>
          <Button
            type="button"
            variant="primary"
            className="movement-add btn-circle"
            disabled={reader}
            onClick={onRecord}
            aria-label="Registrar movimento"
          >
            ＋
          </Button>
        </div>
        <div
          className="movement-chips"
          role="group"
          aria-label="Tipo de movimento"
        >
          {/* "A conferir" só existe para linhas de extrato importado. */}
          {filters
            .filter(
              ([value]) =>
                value !== "review" || totals.review > 0 || filter === "review",
            )
            .map(([value, label]) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={filter === value ? "primary" : "quiet"}
                className="rounded-full"
                aria-pressed={filter === value}
                onClick={() => {
                  setFilter(value);
                  setLimit(40);
                }}
              >
                {label}
              </Button>
            ))}
        </div>
        <Collapsible
          className="movement-account-filter"
          summary={<>Filtrar por conta{account ? " · " + account : ""}</>}
        >
          <Field label="Conta">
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
          </Field>
        </Collapsible>
      </section>
      <div className="movement-history-heading">
        <h2>Histórico do mês</h2>
        <span>
          {filtered.length} {filtered.length === 1 ? "movimento" : "movimentos"}
        </span>
      </div>
      {filtered.length === 0 && (
        <section className="family-card movement-empty rounded-box border border-base-300 bg-base-100">
          <FamilyIcon name="movements" />
          <h3>Nenhum movimento por aqui</h3>
          <p>
            {filter === "fixed" && rows.length > 0
              ? "Nenhum movimento de conta fixa por aqui. Gastos ligados a uma conta fixa aparecem neste filtro."
              : rows.length
                ? "Tente outra busca ou retire os filtros."
                : "Os registros deste mês vão aparecer aqui."}
          </p>
          {rows.length > 0 && (
            <Button
              onClick={() => {
                setQuery("");
                setAccount("");
                setFilter("all");
              }}
            >
              Limpar filtros
            </Button>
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
                !reader && ((!!rowMeta && !neutral) || isConfirmedEvent);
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
              const bankMeta =
                row.source === "bank" ? pendingMeta.get(row.id) : undefined;
              return (
                <div className="movement-row" key={row.id}>
                  <Collapsible
                    // A lista do dia já tem borda e fundo: a linha não repete.
                    className="movement-entry rounded-none border-0 bg-transparent"
                    arrow={false}
                    summary={
                      <>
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
                          role={canReopenCategory ? "Button" : undefined}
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
                                  if (e.key !== "Enter" && e.key !== " ")
                                    return;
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
                            {row.fixed && (
                              <span className="movement-fixed-badge">
                                Conta fixa
                              </span>
                            )}
                          </small>
                          {row.review && (
                            <em>
                              {row.duplicate
                                ? "Possível repetição · a conferir"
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
                      </>
                    }
                  >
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
                              : row.review
                                ? "Em revisão · fora dos totais"
                                : neutral
                                  ? "Entre contas · não conta nos totais"
                                  : "Confirmado"}
                        </dd>
                      </div>
                    </dl>
                    {!reader && bankMeta && (
                      <p className="fine movement-entry-hint">
                        {row.scheduled
                          ? "Saída agendada no banco; já entra nos gastos deste mês. Se cancelou o agendamento, use Remover no menu ⋯."
                          : neutral || row.cardLabel
                            ? "Lido do banco. Se não for de vocês, use Remover no menu ⋯."
                            : row.kind === "income"
                              ? "Entrada já incluída nos totais deste mês. Toque no ícone para mudar a categoria. Se não for uma entrada da família, use Remover no menu ⋯."
                              : "Gasto já incluído nos totais deste mês. Toque no ícone para mudar a categoria. Se não for um gasto, use Remover no menu ⋯."}
                      </p>
                    )}
                  </Collapsible>
                  <MovementRowActions
                    fixedOpen={fixingId === row.id}
                    onFixedClose={() => setFixingId(null)}
                    row={row}
                    categories={state.categories}
                    reader={reader}
                    canReject={!!bankMeta}
                    busy={busy}
                    error={actionError}
                    rejectState={actionState["reject:" + row.id]}
                    onReject={(note, close) =>
                      bankMeta &&
                      void runAction(
                        () =>
                          postApi("banks/review", {
                            id: row.id.slice("bankpending:".length),
                            version: bankMeta.version,
                            decision: "ignore",
                            note,
                          }),
                        "Movimento removido dos totais.",
                        close,
                        "reject:" + row.id,
                      )
                    }
                    onGoToReview={() => {
                      setFilter("review");
                      setLimit(40);
                    }}
                    refresh={refresh}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {filtered.length > limit && (
        <Button
          className="movement-more"
          onClick={() => setLimit((value) => value + 40)}
        >
          Ver mais {Math.min(40, filtered.length - limit)} movimentos
        </Button>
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
              <Button
                aria-label="Fechar"
                disabled={busy}
                onClick={() => setCategorizing(null)}
              >
                ✕
              </Button>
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
              <p className="movement-category-desc">
                {categorizing.description}
              </p>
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
                    categorizing.eventId
                      ? "Deixe em branco para só este"
                      : undefined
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
            {(() => {
              const target = rows.find((r) => r.id === categorizing.id);
              return !reader && target && rowAction(target) ? (
                <Button
                  variant="quiet"
                  icon="↻"
                  disabled={busy}
                  onClick={() => {
                    setCategorizing(null);
                    setFixingId(target.id);
                  }}
                >
                  Tornar conta fixa
                </Button>
              ) : null;
            })()}
          </>
        )}
      </dialog>
    </div>
  );
}
