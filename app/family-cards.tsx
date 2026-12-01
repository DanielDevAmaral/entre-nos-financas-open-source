"use client";
import { useCallback, useState, type FormEvent } from "react";
import { cardOverview } from "../src/domain/card-overview";
import { formatted, brDate } from "../src/domain/format.ts";
import { Button } from "./button";
import { Collapsible } from "./collapsible";
import { Field } from "./field";
import { LimitBar } from "./ds/limit-bar";
import { Panel } from "./ds/panel";
import { StatusChip } from "./ds/status-chip";
import type { ReactNode } from "react";
import {
  useCardProjection,
  useRevealCardFromHash,
} from "./family-cards-hooks.ts";
import {
  cycleDefaults,
  cycleSuccessMessage,
  cycleSummary,
  resolveCardBill,
  resolveLimit,
  summaryView,
  type BillView,
  type Card,
  type Cards,
  type Money,
} from "./family-cards-model.ts";
export function CardsPanel({
  cards,
  month,
  hidden,
  onReview,
  onRefresh,
  reader = false,
}: {
  cards: Cards;
  month: string;
  hidden: boolean;
  onReview: (account: string) => void;
  onRefresh: () => Promise<void>;
  reader?: boolean;
}) {
  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  const overview = cardOverview(cards);
  const projection = useCardProjection(month);
  useRevealCardFromHash(
    cards,
    useCallback((id: string) => setExpandedCard(id), []),
  );
  const money: Money = (v) =>
    hidden ? "••••" : v === null ? "Não informado" : formatted(v, "BRL");
  if (!cards.length) return null;
  const rowById = new Map(overview.rows.map((r) => [r.id, r]));
  const totalLabel =
    overview.unknown === cards.length
      ? "A conferir"
      : money(overview.total_cents);
  return (
    <div role="region" aria-label="Compras e faturas do cartão" className="credit-overview flex flex-col gap-3">
      <Panel
        title="Cartões do mês"
        meta={totalLabel}
        className="mb-0"
      >
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-surface-2"
        role="img"
        aria-label={
          hidden
            ? "Valores ocultos"
            : "Distribuição das faturas por cartão; valores na lista abaixo"
        }
      >
        {!hidden &&
          overview.rows.map((r, i) =>
            r.share > 0 ? (
              <span
                key={r.id}
                className={"h-full flex-none card-color-" + (i % 5)}
                style={{ width: r.share + "%" }}
              />
            ) : null,
          )}
      </div>
      <p className="ds-caption text-xs">
        {overview.hasEstimates ? "Inclui estimativas. " : ""}
        {overview.unknown
          ? `${overview.unknown} cartão(ões) com valor a conferir. `
          : ""}
        Faturas e compras não são somadas duas vezes.
      </p>
      {cards.map((c, i) => (
        <CardRow
          key={c.id}
          card={c}
          colorIndex={i}
          summary={summaryView(rowById.get(c.id)!, money)}
          open={expandedCard === c.id}
          onToggle={() =>
            setExpandedCard((old) => (old === c.id ? null : c.id))
          }
          bill={resolveCardBill(c, projection, month, money)}
          money={money}
          hidden={hidden}
          month={month}
          reader={reader}
          onReview={onReview}
          onRefresh={onRefresh}
        />
      ))}
      </Panel>
    </div>
  );
}

function CardRow({
  card: c,
  colorIndex,
  summary,
  open,
  onToggle,
  bill,
  money,
  hidden,
  month,
  reader,
  onReview,
  onRefresh,
}: {
  card: Card;
  colorIndex: number;
  summary: { meta: string; amount: string };
  open: boolean;
  onToggle: () => void;
  bill: BillView | null;
  money: Money;
  hidden: boolean;
  month: string;
  reader: boolean;
  onReview: (account: string) => void;
  onRefresh: () => Promise<void>;
}) {
  return (
    <details
      id={"card-" + c.local_account_id}
      className="credit-account border-t border-border first:border-t-0"
      open={open}
    >
      <summary
        className="credit-bank-summary flex cursor-pointer list-none items-center gap-3 py-3 after:opacity-60 after:content-['⌄'] [&::-webkit-details-marker]:hidden"
        onClick={(event) => {
          event.preventDefault();
          onToggle();
        }}
      >
        <span
          className={"size-3 shrink-0 rounded-full card-color-" + (colorIndex % 5)}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <strong className="block text-sm font-medium">
            {c.name}
            {c.last_four ? " · " + c.last_four : ""}
          </strong>
          <small className="block text-xs opacity-60">{summary.meta}</small>
        </span>
        <strong className="text-sm font-medium whitespace-nowrap tabular-nums">
          {summary.amount}
        </strong>
      </summary>
      <div className="credit-bank-detail flex flex-col gap-3 pb-3">
        {bill && <CardBill bill={bill} />}
        <CardLimit card={c} money={money} hidden={hidden} />
        {c.credit_limits_review && (
          <p className="ds-caption text-xs text-warn">
            Os limites retornados precisam de conferência no banco.
          </p>
        )}
        {c.bills_read_ok === false && (
          <p className="ds-caption text-xs text-muted">
            A consulta detalhada de faturas não ficou disponível nesta
            leitura. Os dados anteriores foram preservados.
          </p>
        )}
        {!c.connected && (
          <ManualCardForm
            key={c.id + month}
            card={c}
            month={month}
            reader={reader}
            onRefresh={onRefresh}
          />
        )}
        {c.connected && (
          <CycleForm
            accountId={c.local_account_id}
            cycle={c.cycle}
            cycleSchedule={c.cycle_schedule}
            creditDue={c.credit_due_date}
            creditClose={c.credit_close_date}
            reader={reader}
            onRefresh={onRefresh}
          />
        )}
        {c.connected && (
          <Button type="button" onClick={() => onReview(c.local_account_id)}>
            Ver compras no Extrato
          </Button>
        )}
      </div>
    </details>
  );
}

function CardBill({ bill }: { bill: BillView }) {
  return (
    <Bill
      title={bill.title}
      amount={bill.amount}
      status={<StatusChip tone={bill.status.tone} label={bill.status.label} />}
      sub={bill.sub}
    >
      {bill.reviewNote && (
        <small className="block text-xs text-warn">
          O provedor retornou um valor que precisa de conferência no banco.
        </small>
      )}
    </Bill>
  );
}

function CardLimit({
  card,
  money,
  hidden,
}: {
  card: Card;
  money: Money;
  hidden: boolean;
}) {
  const limit = resolveLimit(card);
  if (!limit) return null;
  return (
    <LimitBar
      usedLabel="Limite usado"
      usedValue={money(card.committed_credit_cents)}
      availableLabel="Disponível"
      availableValue={
        card.available_credit_cents !== null
          ? money(card.available_credit_cents)
          : undefined
      }
      totalLabel="Limite total"
      totalValue={money(limit.total)}
      ratio={hidden ? 0 : limit.ratio}
      tone={hidden ? "accent" : limit.tone}
    />
  );
}

/** Bloco de fatura: título/status/sub à esquerda, valor à direita, notas abaixo. */
function Bill({
  title,
  sub,
  amount,
  status,
  children,
}: {
  title: string;
  sub: ReactNode;
  amount: string;
  status?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border bg-surface-2/60 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm font-medium text-ink">{title}</strong>
            {status}
          </div>
          <small className="mt-0.5 block text-xs text-muted">{sub}</small>
        </div>
        <strong className="font-numeric text-sm font-semibold whitespace-nowrap tabular-nums text-ink">{amount}</strong>
      </div>
      {children}
    </div>
  );
}

function ScheduledChange({
  scheduled,
  reader,
  busy,
  onCancel,
}: {
  scheduled: NonNullable<NonNullable<Card["cycle_schedule"]>["scheduled"]>;
  reader: boolean;
  busy: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="ds-caption text-xs opacity-60 flex flex-col gap-2" role="status">
      <p>
        Mudança agendada: a partir de {brDate(scheduled.valid_from)} o
        cartão passa a fechar dia {scheduled.closing_day} e vencer dia{" "}
        {scheduled.due_day}.
        {scheduled.first_close_date && scheduled.first_due_date
          ? ` A primeira fatura no novo ciclo fecha em ${brDate(scheduled.first_close_date)} e vence em ${brDate(scheduled.first_due_date)}.`
          : ""}
      </p>
      {!reader && (
        <Button type="button" onClick={onCancel} disabled={busy}>
          Cancelar mudança
        </Button>
      )}
    </div>
  );
}

function CycleForm({
  accountId,
  cycle,
  cycleSchedule,
  creditDue,
  creditClose,
  reader,
  onRefresh,
}: {
  accountId: string;
  cycle: Card["cycle"];
  cycleSchedule: Card["cycle_schedule"];
  creditDue: string | null;
  creditClose: string | null;
  reader: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  // Com ciclo salvo, o fechamento e o vencimento da fatura aberta vêm do ciclo
  // vigente (cycle_schedule). Sem ciclo salvo, pré-preenche com o que o banco
  // retornou: vencimento do cartão; fechamento do banco quando há, senão
  // estima vencimento − 10 dias (a pessoa confirma; nada grava sozinho).
  const scheduled = cycleSchedule?.scheduled ?? null;
  const { dueDefault, closeDefault, closeEstimated } = cycleDefaults(
    cycle,
    cycleSchedule,
    creditDue,
    creditClose,
  );
  async function submit(closeDate: string, dueDate: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/cards/cycle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          account_id: accountId,
          close_date: closeDate,
          due_date: dueDate,
        }),
      });
      const result = await r.json();
      if (!r.ok)
        throw new Error(result.error || "Não foi possível salvar o ciclo.");
      // Sucesso do POST é definitivo assim que o servidor responde ok. A
      // atualização da tela (onRefresh) é um passo separado: se falhar, o
      // ciclo já foi salvo, só a tela não recarregou.
      setMessage(cycleSuccessMessage(result));
      try {
        await onRefresh();
      } catch {
        setMessage(
          "Salvo, mas não foi possível atualizar a tela. Recarregue a página.",
        );
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Não foi possível salvar.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    await submit(String(data.get("close_date")), String(data.get("due_date")));
  }
  // Cancelar a mudança agendada = reenviar o fechamento e o vencimento da
  // fatura aberta do ciclo vigente; o servidor devolve cancel_future.
  async function cancelScheduled() {
    if (!cycleSchedule) return;
    await submit(cycleSchedule.open_close_date, cycleSchedule.open_due_date);
  }
  // Leitor sem ciclo informado não tem nada a expandir: um <details> vazio
  // confundiria. Mostra uma frase estática curta.
  if (reader && !cycle)
    return (
      <p className="ds-caption text-xs opacity-60">Fechamento e vencimento ainda não informados.</p>
    );
  return (
    <Collapsible
      defaultOpen={!cycle && creditDue !== null && !reader}
      summary={cycleSummary(cycle, creditDue)}
    >
      {scheduled && (
        <ScheduledChange
          scheduled={scheduled}
          reader={reader}
          busy={busy}
          onCancel={cancelScheduled}
        />
      )}
      {!reader && (
        <form
          key={`${scheduled?.valid_from ?? ""}|${closeDefault}|${dueDefault}`}
          onSubmit={save}
          className="card-cycle-form"
        >
          {!cycle && creditDue !== null && (
            <p className="ds-caption text-xs opacity-60">
              Preenchemos com as datas do banco; confira e salve para ativar a
              projeção.
            </p>
          )}
          <Field label="Próximo fechamento">
            <input
              type="date"
              name="close_date"
              required
              defaultValue={closeDefault}
            />
          </Field>
          {closeEstimated && (
            <p className="ds-caption text-xs opacity-60">
              Sugerimos 10 dias antes do vencimento; ajuste se fechar em outro
              dia.
            </p>
          )}
          <Field label="Vencimento dessa fatura">
            <input
              type="date"
              name="due_date"
              required
              defaultValue={dueDefault}
            />
          </Field>
          <p className="ds-caption text-xs opacity-60">
            Usamos esses dias para os próximos meses; alterações passam a valer
            após o fechamento atual.
          </p>
          <Button type="submit" busy={busy} busyLabel="Salvando…">
            Salvar ciclo do cartão
          </Button>
        </form>
      )}
      {message && (
        <p
          role="status"
          className="rounded-xl border border-info/25 bg-info-bg px-3.5 py-2.5 text-sm text-ink"
        >
          {message}
        </p>
      )}
    </Collapsible>
  );
}

function ManualCardForm({
  card,
  month,
  reader,
  onRefresh,
}: {
  card: Card;
  month: string;
  reader: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const value = (v: string | null | undefined) =>
    v == null
      ? ""
      : (BigInt(v) / 100n).toString() +
        "," +
        (BigInt(v) % 100n).toString().padStart(2, "0");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/cards/manual", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          account_id: card.local_account_id,
          month,
          limit: data.get("limit"),
          amount: data.get("amount"),
          due_date: data.get("due_date"),
          paid: data.get("paid") === "on",
        }),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error || "Não foi possível salvar.");
      await onRefresh();
      setMessage(
        "Salvo. Nenhuma compra ou pagamento foi lançado no histórico.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  if (reader) return null;
  return (
    <Collapsible
      summary={
        card.manual_bill ? "Editar limite e fatura" : "Informar limite e fatura"
      }
    >
      <form className="card-cycle-form" onSubmit={save}>
        <p className="ds-caption text-xs opacity-60">
          Fatura com vencimento em {month.slice(5)}/{month.slice(0, 4)}.
        </p>
        <Field label="Limite total (R$)">
          <input
            name="limit"
            inputMode="decimal"
            placeholder="Ex.: 5.000,00"
            defaultValue={value(card.manual_limit_cents)}
          />
        </Field>
        <Field label="Valor da fatura (R$)">
          <input
            name="amount"
            inputMode="decimal"
            placeholder="Ex.: 850,00"
            defaultValue={value(card.manual_bill?.amount_cents)}
          />
        </Field>
        <Field label="Vencimento da fatura">
          <input
            name="due_date"
            type="date"
            min={month + "-01"}
            max={new Date(
              Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
            )
              .toISOString()
              .slice(0, 10)}
            defaultValue={card.manual_bill?.due_date ?? ""}
          />
        </Field>
        <label className="manual-card-paid">
          <input
            name="paid"
            type="checkbox"
            defaultChecked={card.manual_bill?.paid ?? false}
          />
          Esta fatura já foi paga
        </label>
        <p className="ds-caption text-xs opacity-60">
          Marcar como paga apenas encerra o lembrete deste mês, sem criar nova
          despesa.
        </p>
        <Button type="submit" busy={busy} busyLabel="Salvando…">
          Salvar limite e fatura
        </Button>
      </form>
      {message && (
        <p
          role="status"
          className="rounded-xl border border-info/25 bg-info-bg px-3.5 py-2.5 text-sm text-ink"
        >
          {message}
        </p>
      )}
    </Collapsible>
  );
}
