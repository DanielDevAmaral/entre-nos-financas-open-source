import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bankMovement,
  movementTotals,
  visibleMovements,
  type Movement,
} from "../src/domain/movements.ts";
const row = (
  id: string,
  kind: string | null,
  amount: string,
  extra: Partial<Movement> = {},
): Movement => ({
  id,
  kind,
  amount,
  date: "2026-10-24",
  description: "Mercado São João",
  account: "Nubank",
  category: "Alimentação",
  review: false,
  duplicate: false,
  ...extra,
});
test("movement totals exclude previews, internal transfers and invoice payments; purchases counted only once", () => {
  const totals = movementTotals([
    row("1", "income", "100000"),
    row("2", "expense", "-3000"),
    row("3", "card_purchase", "-2000"),
    row("4", "card_payment", "-2000"),
    row("5", "transfer", "-40000"),
    row("6", "refund", "500"),
    row("7", null, "900000", { review: true }),
    row("8", "expense", "-99999", { review: true }),
  ]);
  assert.deepEqual(totals, {
    income: "100000",
    expense: "4500",
    transfers: 1,
    review: 2,
  });
});
test("movement search matches account, category and accent-insensitive words; review never classified from sign", () => {
  const rows = [
    row("older", "expense", "-1", { date: "2026-10-01" }),
    row("newer", null, "500", { review: true }),
    row("itau", "income", "400", { account: "Itaú", date: "2026-10-25" }),
  ];
  assert.equal(visibleMovements(rows, "itau", "income", "")[0].id, "itau");
  assert.equal(
    visibleMovements(rows, "alimentacao sao", "review", "Nubank")[0].id,
    "newer",
  );
  assert.equal(visibleMovements(rows, "", "income", "Nubank").length, 0);
  assert.deepEqual(
    visibleMovements(rows, "", "all", "").map((r) => r.id),
    ["itau", "newer", "older"],
  );
});
test("filtro Fixas: movimentos ligados a conta fixa, de qualquer grupo", () => {
  const rows = [
    row("aluguel", "expense", "-290000", { fixed: true }),
    row("carro", "card_purchase", "-140000", { fixed: true }),
    row("mercado", "expense", "-30000"),
    row("sem", "expense", "-1000", { category: null }),
  ];
  assert.deepEqual(
    visibleMovements(rows, "", "fixed", "").map((r) => r.id).sort(),
    ["aluguel", "carro"],
  );
});

test("bank rows never wait for approval: they count by sign, own transfers and investments are neutral, repeats join the existing entry", () => {
  const bank = (group: string | null, amount: string, extra = {}) => ({
    id: "b",
    version: 1,
    transaction_date: "2026-11-10",
    description: "LOJA",
    amount_cents: amount,
    account_name: "Itau",
    account_kind: "checking",
    group,
    autospend: false,
    scheduled: false,
    suggested_category: "Mercado",
    ...extra,
  });
  const rows = [
    bankMovement(bank("expense", "-1000")),
    bankMovement(bank("income", "5000")),
    bankMovement(bank("pending", "-300")),
    bankMovement(bank("transfer", "-2000")),
    bankMovement(bank("investment", "-4000")),
    bankMovement(bank("card", "-7000")),
  ].map((r) => r!);
  assert.ok(rows.every((r) => !r.review));
  assert.deepEqual(
    rows.map((r) => r.kind),
    ["expense", "income", "expense", "transfer", "investment_buy", "card_payment"],
  );
  const totals = movementTotals(rows);
  assert.equal(totals.expense, "1300");
  assert.equal(totals.income, "5000");
  assert.equal(totals.review, 0);
  assert.equal(bankMovement(bank("duplicate", "-1000")), null);
  assert.equal(bankMovement(bank("history", "-1000")), null);
  const card = bankMovement(bank("expense", "-900", { account_kind: "card" }))!;
  assert.equal(card.kind, null);
  assert.equal(card.cardLabel, "Itau");
});
