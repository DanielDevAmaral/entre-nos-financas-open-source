import { test } from "node:test";
import assert from "node:assert/strict";
import {
  categoryFor,
  isIncomeCategory,
  resolveCategory,
} from "../src/server/assisted.ts";

test("isIncomeCategory distinguishes income and expense categories", () => {
  assert.equal(isIncomeCategory("Receitas profissionais"), true);
  assert.equal(isIncomeCategory("Outras receitas"), true);
  assert.equal(isIncomeCategory("Rendimentos"), true);
  assert.equal(isIncomeCategory("Despesas de trabalho"), false);
  assert.equal(isIncomeCategory("Outras despesas"), false);
  assert.equal(isIncomeCategory("Alimentação fora"), false);
});

test("incoming credits fall back to Outras receitas and ignore expense rules", () => {
  assert.deepEqual(
    categoryFor("Transferência Recebida|Izabela Maia Figueiredo Brant Papa", {
      income: true,
    }),
    { name: "Outras receitas", strong: false },
  );

  assert.deepEqual(
    categoryFor("Transferência Recebida|Cafe Central", { income: true }),
    { name: "Outras receitas", strong: false },
  );

  assert.deepEqual(
    categoryFor("REMUNERACAO/SALARIO ACME", { income: true }),
    { name: "Receitas profissionais", strong: true },
  );

  assert.deepEqual(
    categoryFor("REND PAGO APLICACAO", { income: true }),
    { name: "Rendimentos", strong: true },
  );

  const rules = [
    { match_text: "BRUNO ANTONIO VIEIRA", category_name: "Despesas de trabalho" },
    { match_text: "CLIENTE ACME", category_name: "Receitas profissionais" },
  ];

  assert.deepEqual(
    resolveCategory(rules, "Transferência Recebida|BRUNO ANTONIO VIEIRA", {
      income: true,
    }),
    { name: "Outras receitas", strong: false },
  );

  assert.deepEqual(
    resolveCategory(rules, "Transferência Enviada|BRUNO ANTONIO VIEIRA"),
    { name: "Despesas de trabalho", strong: true },
  );

  assert.deepEqual(
    resolveCategory(rules, "PIX RECEBIDO CLIENTE ACME", { income: true }),
    { name: "Receitas profissionais", strong: true },
  );

  const customIncomeRules = [
    { match_text: "TRANSFERENCIA RECEBIDA|FREELA", category_name: "Freela" },
    { match_text: "TRANSFERENCIA RECEBIDA|ERRADA", category_name: "Despesas de trabalho" },
  ];

  assert.deepEqual(
    resolveCategory(customIncomeRules, "Transferência Recebida|FREELA", {
      income: true,
    }),
    { name: "Freela", strong: true },
  );

  assert.deepEqual(
    resolveCategory(customIncomeRules, "Transferência Recebida|ERRADA", {
      income: true,
    }),
    { name: "Outras receitas", strong: false },
  );
});
