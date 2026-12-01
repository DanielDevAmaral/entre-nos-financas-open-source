import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cycleDefaults,
  cycleSuccessMessage,
  cycleSummary,
  minusDays,
  resolveCardBill,
  resolveLimit,
  type Card,
  type CardProjection,
  type Money,
} from "../app/family-cards-model.ts";

const money: Money = (v) => (v === null ? "N/I" : "R$" + v);
const card = (over: Record<string, unknown> = {}) =>
  ({
    local_account_id: "a1",
    connected: true,
    bills: [],
    projection: null,
    manual_bill: null,
    balance_cents: "500",
    credit_due_date: null,
    credit_limit_cents: null,
    manual_limit_cents: null,
    committed_credit_cents: null,
    ...over,
  }) as unknown as Card;
const projectionWith = (month: Record<string, unknown>) =>
  ({
    cards: [{ account_id: "a1", months: [{ due_month: "2026-12", ...month }] }],
  }) as unknown as CardProjection;

test("bill: projeção do mês vence e marca fatura fechada do banco", () => {
  const view = resolveCardBill(
    card({ bills: [{ due_date: "2026-12-10", needs_review: false }] }),
    projectionWith({
      source: "bank",
      provisional: false,
      total_cents: "900",
      bank_cents: "900",
      cycle_cents: "0",
      purchase_count: 2,
    }),
    "2026-12",
    money,
  )!;
  assert.equal(view.title, "Fatura do mês");
  assert.equal(view.amount, "R$900");
  assert.deepEqual(view.status, { tone: "ok", label: "Fechada" });
  assert.equal(
    view.sub,
    "Informado pelo banco · vence 10/12/2026 · 2 compra(s)",
  );
  assert.equal(view.reviewNote, false);
});

test("bill: projeção com fatura a conferir e valor zerado pede conferência", () => {
  const view = resolveCardBill(
    card({ bills: [{ due_date: "2026-12-10", needs_review: true }] }),
    projectionWith({
      source: "bank",
      provisional: false,
      total_cents: "0",
      bank_cents: "0",
      cycle_cents: "0",
      purchase_count: 0,
    }),
    "2026-12",
    money,
  )!;
  assert.equal(view.amount, "Conferir valor");
  assert.equal(view.status.label, "A conferir");
  assert.equal(view.reviewNote, true);
});

test("bill: projeção por ciclo é estimativa e provisória é sinalizada", () => {
  const view = resolveCardBill(
    card({ projection: { due_date: "2026-12-12" } }),
    projectionWith({
      source: "cycle",
      provisional: true,
      total_cents: "300",
      bank_cents: "0",
      cycle_cents: "300",
      purchase_count: 0,
    }),
    "2026-12",
    money,
  )!;
  assert.deepEqual(view.status, { tone: "accent", label: "Estimativa" });
  assert.equal(
    view.sub,
    "Estimado pelo ciclo · vence 12/12/2026 · provisório",
  );
});

test("bill: sem projeção usa a fatura do banco, depois a estimativa, depois a posição", () => {
  const bank = resolveCardBill(
    card({
      bills: [
        {
          due_date: "2026-12-10",
          close_date: "2026-12-03",
          total_cents: "700",
          needs_review: false,
        },
      ],
    }),
    null,
    "2026-12",
    money,
  )!;
  assert.equal(bank.title, "Fatura com vencimento em 10/12/2026");
  assert.equal(bank.sub, "Fechamento: 03/12/2026");

  const estimate = resolveCardBill(
    card({
      projection: {
        due_date: "2026-12-12",
        start_date: "2026-11-05",
        close_date: "2026-12-05",
        total_cents: "400",
        purchase_count: 3,
        needs_review: false,
      },
    }),
    null,
    "2026-12",
    money,
  )!;
  assert.equal(estimate.title, "Estimativa para 12/12/2026");
  assert.equal(
    estimate.sub,
    "Compras de 05/11/2026 a 05/12/2026 · 3 compra(s)",
  );

  const position = resolveCardBill(card(), null, "2026-12", money)!;
  assert.deepEqual(position.status, { tone: "neutral", label: "Posição atual" });
  assert.equal(position.sub, "Sem fatura fechada neste mês");
  assert.equal(position.amount, "R$500");
});

test("bill: cartão manual mostra fatura informada ou nada", () => {
  assert.equal(
    resolveCardBill(card({ connected: false }), null, "2026-12", money),
    null,
  );
  const view = resolveCardBill(
    card({
      connected: false,
      manual_bill: { amount_cents: "100", due_date: "2026-12-09", paid: true },
    }),
    null,
    "2026-12",
    money,
  )!;
  assert.deepEqual(view.status, { tone: "ok", label: "Paga" });
  assert.equal(view.sub, "Vencimento: 09/12/2026");
});

test("limit: usa o limite do banco ou o informado e escolhe o tom pelos 75% e 90%", () => {
  assert.equal(resolveLimit(card()), null);
  const at = (used: string) =>
    resolveLimit(
      card({ credit_limit_cents: "1000", committed_credit_cents: used }),
    )!;
  assert.equal(at("500").tone, "accent");
  assert.equal(at("750").tone, "warn");
  assert.equal(at("900").tone, "danger");
  assert.equal(at("5000").ratio, 100);
  assert.equal(
    resolveLimit(card({ credit_limit_cents: "1000" }))!.ratio,
    0,
  );
  assert.equal(
    resolveLimit(
      card({ connected: false, manual_limit_cents: "2000", credit_limit_cents: "1" }),
    )!.total,
    "2000",
  );
});

test("ciclo: datas padrão e estimativa de fechamento 10 dias antes do vencimento", () => {
  assert.equal(minusDays("2026-12-05", 10), "2026-11-25");
  const bankOnly = cycleDefaults(null, null, "2026-12-15", null);
  assert.deepEqual(bankOnly, {
    dueDefault: "2026-12-15",
    closeDefault: "2026-12-05",
    closeEstimated: true,
  });
  assert.deepEqual(cycleDefaults(null, null, null, null), {
    dueDefault: "",
    closeDefault: "",
    closeEstimated: false,
  });
  assert.equal(
    cycleDefaults(null, null, "2026-12-15", "2026-12-04").closeEstimated,
    false,
  );
});

test("ciclo: título do bloco e mensagens de sucesso", () => {
  assert.equal(
    cycleSummary({ closing_day: 5, due_day: 15 } as Card["cycle"], null),
    "Ciclo informado: fecha dia 5 · vence dia 15",
  );
  assert.equal(
    cycleSummary(null, "2026-12-15"),
    "Confirmar fechamento e vencimento sugeridos pelo banco",
  );
  assert.equal(cycleSummary(null, null), "Informar fechamento e vencimento");
  assert.equal(
    cycleSuccessMessage({
      action: "schedule",
      valid_from: "2026-12-05",
      first_close_date: "2027-01-05",
      first_due_date: "2027-01-15",
    }),
    "Mudança agendada a partir de 05/12/2026. A primeira fatura no novo ciclo fecha em 05/01/2027 e vence em 15/01/2027.",
  );
  assert.equal(
    cycleSuccessMessage({ action: "cancel_future" }),
    "Mudança cancelada. O ciclo atual continua valendo.",
  );
  assert.equal(
    cycleSuccessMessage({ action: "unchanged" }),
    "Nada mudou: esse já é o ciclo do cartão.",
  );
  assert.equal(cycleSuccessMessage({}), "Ciclo salvo.");
});
