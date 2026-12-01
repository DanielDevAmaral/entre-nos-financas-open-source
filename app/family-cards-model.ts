// Modelo puro da lista de cartões do Mês: recebe o que readCards/readCardProjection
// devolvem e entrega textos, tons e números prontos. Sem React, sem fetch.
import type { readCards, readCardProjection } from "../src/server/cards.ts";
import type { cardOverview } from "../src/domain/card-overview.ts";
import { brDate } from "../src/domain/format.ts";

export type Cards = Awaited<ReturnType<typeof readCards>>;
export type Card = Cards[number];
export type CardProjection = Awaited<ReturnType<typeof readCardProjection>>;
type ProjectionMonth = CardProjection["cards"][number]["months"][number];
type OverviewRow = ReturnType<typeof cardOverview>["rows"][number];

export type Money = (v: string | null) => string;
export type ChipTone = "ok" | "warn" | "accent" | "neutral";
export type BillView = {
  title: string;
  amount: string;
  status: { tone: ChipTone; label: string };
  sub: string;
  /** Mostra o aviso "o provedor retornou um valor que precisa de conferência". */
  reviewNote: boolean;
};

const REVIEW_STATUS = { tone: "warn", label: "A conferir" } as const;
const ESTIMATE_STATUS = { tone: "accent", label: "Estimativa" } as const;
const CLOSED_STATUS = { tone: "ok", label: "Fechada" } as const;

function projectionSourceLabel(source: ProjectionMonth["source"]): string {
  if (source === "bank") return "Informado pelo banco";
  if (source === "cycle") return "Estimado pelo ciclo";
  return "Banco e estimativa";
}

function fromProjection(
  c: Card,
  p: ProjectionMonth,
  money: Money,
): BillView {
  const firstBankBill = c.bills[0];
  const hasReviewBill = c.bills.some((b) => b.needs_review);
  const isClosedBank =
    p.source === "bank" && !p.provisional && !hasReviewBill;
  const status = isClosedBank
    ? CLOSED_STATUS
    : hasReviewBill && p.source === "bank"
      ? REVIEW_STATUS
      : ESTIMATE_STATUS;
  const dueLabel = firstBankBill?.due_date
    ? brDate(firstBankBill.due_date)
    : c.projection
      ? brDate(c.projection.due_date)
      : null;
  const amount =
    hasReviewBill && p.bank_cents === "0" && p.cycle_cents === "0"
      ? "Conferir valor"
      : money(p.total_cents);
  return {
    title: "Fatura do mês",
    amount,
    status,
    sub:
      projectionSourceLabel(p.source) +
      (dueLabel ? ` · vence ${dueLabel}` : "") +
      (p.provisional ? " · provisório" : "") +
      (p.purchase_count ? ` · ${p.purchase_count} compra(s)` : ""),
    reviewNote: hasReviewBill,
  };
}

function fromBankBill(b: Card["bills"][number], money: Money): BillView {
  return {
    title: "Fatura com vencimento em " + brDate(b.due_date),
    amount: b.needs_review ? "Conferir valor" : money(b.total_cents),
    status: b.needs_review ? REVIEW_STATUS : CLOSED_STATUS,
    sub: b.close_date
      ? "Fechamento: " + brDate(b.close_date)
      : "Informada pelo banco",
    reviewNote: b.needs_review,
  };
}

function fromEstimate(
  p: NonNullable<Card["projection"]>,
  money: Money,
): BillView {
  return {
    title: "Estimativa para " + brDate(p.due_date),
    amount: money(p.total_cents),
    status: p.needs_review ? REVIEW_STATUS : ESTIMATE_STATUS,
    sub: `Compras de ${brDate(p.start_date)} a ${brDate(p.close_date)} · ${p.purchase_count} compra(s)`,
    reviewNote: false,
  };
}

function fromPosition(c: Card, money: Money): BillView {
  return {
    title: "Posição atual do cartão",
    amount: money(c.balance_cents),
    status: { tone: "neutral", label: "Posição atual" },
    sub: c.credit_due_date
      ? "Vencimento informado: " + brDate(c.credit_due_date)
      : "Sem fatura fechada neste mês",
    reviewNote: false,
  };
}

function fromManual(
  m: NonNullable<Card["manual_bill"]>,
  money: Money,
): BillView {
  return {
    title: "Fatura informada",
    amount: money(m.amount_cents),
    status: m.paid
      ? { tone: "ok", label: "Paga" }
      : { tone: "warn", label: "Em aberto" },
    sub: "Vencimento: " + brDate(m.due_date),
    reviewNote: false,
  };
}

/** Qual fatura o cartão mostra: projeção do mês, fatura do banco, estimativa, posição ou fatura manual. */
export function resolveCardBill(
  c: Card,
  projection: CardProjection | null,
  month: string,
  money: Money,
): BillView | null {
  if (!c.connected) return c.manual_bill ? fromManual(c.manual_bill, money) : null;
  const projBill = projection?.cards
    .find((p) => p.account_id === c.local_account_id)
    ?.months.find((m) => m.due_month === month);
  if (projBill) return fromProjection(c, projBill, money);
  if (c.bills[0]) return fromBankBill(c.bills[0], money);
  if (c.projection) return fromEstimate(c.projection, money);
  return fromPosition(c, money);
}

export type LimitView = {
  total: string;
  ratio: number;
  tone: "danger" | "warn" | "accent";
};

/** Limite do cartão (do banco ou informado) com a porcentagem usada e o tom da barra. */
export function resolveLimit(c: Card): LimitView | null {
  const total = c.connected ? c.credit_limit_cents : c.manual_limit_cents;
  if (total === null) return null;
  const totalBig = BigInt(total);
  const usedBig =
    c.committed_credit_cents !== null ? BigInt(c.committed_credit_cents) : null;
  const ratio =
    totalBig > 0n && usedBig !== null
      ? Math.min(100, Math.max(0, Number((usedBig * 100n) / totalBig)))
      : 0;
  const tone = ratio >= 90 ? "danger" : ratio >= 75 ? "warn" : "accent";
  return { total, ratio, tone };
}

/** Linha de resumo do cartão (origem do valor e vencimento) e o valor à direita. */
export function summaryView(
  row: OverviewRow,
  money: Money,
): { meta: string; amount: string } {
  return {
    meta: row.source + (row.due_date ? " · " + brDate(row.due_date) : ""),
    amount: row.amount_cents === null ? "—" : money(row.amount_cents),
  };
}

// Vencimento − N dias, em UTC puro (mesma convenção T12:00:00Z do app).
export function minusDays(isoDate: string, days: number): string {
  const d = new Date(isoDate + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Datas pré-preenchidas do formulário de ciclo. Nada grava sozinho: a pessoa confirma. */
export function cycleDefaults(
  cycle: Card["cycle"],
  cycleSchedule: Card["cycle_schedule"],
  creditDue: string | null,
  creditClose: string | null,
) {
  return {
    dueDefault:
      cycleSchedule?.open_due_date ??
      cycle?.effective_due_date ??
      creditDue ??
      "",
    closeDefault:
      cycleSchedule?.open_close_date ??
      cycle?.effective_close_date ??
      creditClose ??
      (creditDue ? minusDays(creditDue, 10) : ""),
    closeEstimated: !cycle && !creditClose && creditDue !== null,
  };
}

/** Título do bloco recolhível do formulário de ciclo. */
export function cycleSummary(
  cycle: Card["cycle"],
  creditDue: string | null,
): string {
  if (cycle)
    return `Ciclo informado: fecha dia ${cycle.closing_day} · vence dia ${cycle.due_day}`;
  return creditDue !== null
    ? "Confirmar fechamento e vencimento sugeridos pelo banco"
    : "Informar fechamento e vencimento";
}

/** Mensagem de sucesso conforme a ação devolvida pelo servidor. */
export function cycleSuccessMessage(result: {
  action?: string;
  valid_from?: string | null;
  first_close_date?: string | null;
  first_due_date?: string | null;
}): string {
  if (result.action === "schedule" || result.action === "replace_future")
    return `Mudança agendada a partir de ${brDate(result.valid_from ?? "")}. A primeira fatura no novo ciclo fecha em ${brDate(result.first_close_date ?? "")} e vence em ${brDate(result.first_due_date ?? "")}.`;
  if (result.action === "cancel_future")
    return "Mudança cancelada. O ciclo atual continua valendo.";
  if (result.action === "unchanged")
    return "Nada mudou: esse já é o ciclo do cartão.";
  return "Ciclo salvo.";
}
