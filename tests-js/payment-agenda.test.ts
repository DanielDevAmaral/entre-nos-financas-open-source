import assert from "node:assert/strict";
import { test } from "node:test";
import { paymentAgenda } from "../src/domain/payment-agenda.ts";
import { paymentReminders } from "../src/domain/reminders.ts";

const date = "2026-11-15";
const pending = paymentReminders([
  { id: "energy", label: "Energia", purpose: "expense", status: "partial", due_date: "2026-11-10", planned_cents: "20900", paid_cents: "15000" },
  { id: "internet", label: "Internet", purpose: "expense", status: "open", due_date: "2026-11-20", planned_cents: null, paid_cents: null },
], date).dated;

const card = (id: string) => ({
  id, local_account_id: id, name: id, manual_bill: null, bills: [], projection: null,
});
const estimate = { total_cents: "12500", due_date: date, needs_review: false };

test("agenda ordena contas e faturas na mesma lista e distingue valor parcial, estimado e indefinido", () => {
  const rows = paymentAgenda([
    { ...card("estimado"), projection: estimate },
    { ...card("manual"), manual_bill: { amount_cents: "5000", due_date: "2026-11-14", paid: false }, projection: estimate },
  ], pending);
  assert.deepEqual(rows.map((r) => [r.source, r.amount_cents]), [
    ["plan", "5900"], ["manual", "5000"], ["cycle", "12500"], ["plan", null],
  ]);
});

test("agenda descarta projeção zerada ou substituída por fatura e só pede revisão bancária uma vez", () => {
  const rows = paymentAgenda([
    { ...card("paga"), manual_bill: { amount_cents: "5000", due_date: date, paid: true }, projection: estimate },
    { ...card("vazia"), projection: { ...estimate, total_cents: "0" } },
    { ...card("oficial"), bills: [{ needs_review: false, due_date: date }], projection: estimate },
    { ...card("revisao"), bills: [
      { needs_review: true, due_date: "2026-11-19" },
      { needs_review: true, due_date: date },
    ], projection: estimate },
  ], []);
  assert.deepEqual(rows.map((r) => [r.source, r.id, r.due_date, r.amount_cents]), [
    ["bank-review", "revisao", date, null],
  ]);
});
