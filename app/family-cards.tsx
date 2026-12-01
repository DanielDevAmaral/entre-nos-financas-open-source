"use client";
import { useCallback, useState } from "react";
import { cardOverview } from "../src/domain/card-overview";
import { formatted } from "../src/domain/format.ts";
import { Button } from "./button";
import { CycleForm, ManualCardForm } from "./family-cards-forms.tsx";
import { LimitBar } from "./ds/limit-bar";
import { Panel } from "./ds/panel";
import { StatusChip } from "./ds/status-chip";
import type { ReactNode } from "react";
import {
  useCardProjection,
  useRevealCardFromHash,
} from "./family-cards-hooks.ts";
import {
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
