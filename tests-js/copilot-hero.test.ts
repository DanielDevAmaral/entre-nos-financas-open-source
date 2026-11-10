import { test } from "node:test";
import assert from "node:assert/strict";
import { breakdown } from "../src/domain/copilot-breakdown.ts";
import { heroView, breakdownRows } from "../app/copilot/hero.ts";
import { stepCopy } from "../app/copilot/next-step-copy.ts";
import { apiAmount, moneyOf } from "../app/copilot/money.ts";
import type { CopilotWire } from "../src/server/copilot.ts";

const money = moneyOf(false);
const out = (key: string, date: string, cents: bigint) => ({
  key,
  direction: "out" as const,
  cons: { date, cents },
});

test("breakdown: soma até o dia mais apertado fecha com o livre", () => {
  const b = breakdown({
    today: "2026-11-05",
    sConf: 480000n,
    flows: [
      out("item:aluguel", "2026-11-10", 200000n),
      out("bill:card:2026-11", "2026-11-03", 80000n), // vencido: cai em hoje
      out("day:2026-11-06", "2026-11-06", 4000n),
      out("day:card:card:2026-12", "2026-12-01", 30000n),
      out("reserve:p", "2026-11-05", 15000n),
      { key: "inc:sal", direction: "in" as const, cons: { date: "2026-12-05", cents: 480000n } },
    ],
    low: { day: "2026-11-30", cents: 175000n },
    margin: 20000n,
  });
  assert.equal(b.bills, 280000n);
  assert.equal(b.everyday, 4000n);
  assert.equal(b.reserve, 15000n);
  assert.equal(b.income, 0n, "entrada depois do dia mais apertado fica fora");
  assert.equal(b.livre, 155000n);
  // O que o motor descontou além dos fluxos (ex.: saldo desatualizado) fecha a conta.
  assert.equal(
    b.start + b.income - b.bills - b.everyday - b.reserve + b.adjust - b.margin,
    b.livre,
  );
});

function wire(over: Partial<CopilotWire>): CopilotWire {
  return {
    today: "2026-11-05",
    until: "2026-12-04",
    state: "CONFIRMADO",
    status: { kind: "free", livre: "34000" },
    livre: "34000",
    margin: "20000",
    capacity: "34000",
    suggestion: "17000",
    target: "45000",
    goal: null,
    action: { kind: "ok", livre: "34000", until: "2026-12-04" },
    overspent: [],
    overdue: [],
    breakdown: {
      start: "480000",
      income: "0",
      bills: "310000",
      everyday: "116000",
      reserve: "0",
      adjust: "0",
      margin: "20000",
      livre: "34000",
      lowDay: "2026-12-04",
    },
    ...over,
  };
}

test("hero: livre, margem, falta e sem dados", () => {
  assert.deepEqual(heroView(wire({}), money).chip, { tone: "ok", label: "Confiável" });
  assert.equal(heroView(wire({}), money).eyebrow, "Livre até 04/12");
  const margin = heroView(wire({ status: { kind: "margin", used: "16000" } }), money);
  assert.equal(margin.value, "R$ 0,00");
  assert.match(margin.caption, /usando R\$ 160,00 da margem de R\$ 200,00/);
  const short = heroView(wire({ status: { kind: "short", missing: "1000" } }), money);
  assert.equal(short.value, "Faltam R$ 10,00");
  assert.equal(short.chip.tone, "danger");
  const none = heroView(wire({ state: "INDETERMINADO" }), money);
  assert.equal(none.value, "Faltam dados");
  assert.equal(none.expandable, false);
});

test("como chegamos: só parcelas diferentes de zero e o livre por último", () => {
  const rows = breakdownRows(wire({}), money);
  assert.deepEqual(
    rows.map((r) => r.title),
    ["Na conta hoje", "Contas até 04/12", "Dia a dia até 04/12", "Margem e reserva na conta", "Livre"],
  );
  assert.equal(rows.at(-1)?.trail, "R$ 340,00");
});

test("próximo passo: textos de cada caso", () => {
  const need = stepCopy(
    wire({ action: { kind: "need_data", gap: { key: "saldo:x", quality: "unbounded", impact: "unbounded", reason: "" } } }),
    money,
  );
  assert.match(need!.body, /Atualize o saldo/);
  const short = stepCopy(
    wire({
      action: {
        kind: "short",
        missing: "15000",
        until: "2026-12-04",
        overspent: [{ category: "Delivery", over: "20000" }],
        canPausePlan: false,
      },
    }),
    money,
  );
  assert.equal(short!.meta, "Acima do normal: delivery +R$ 200,00");
  assert.match(short!.body, /Faltam R\$ 150,00/);
  assert.equal(stepCopy(wire({}), money)!.title, "Tudo certo por agora");
  assert.equal(
    stepCopy(wire({ action: { kind: "decide", suggestion: "17000", capacity: "34000" } }), money),
    null,
  );
});

test("apiAmount: centavos no formato da API", () => {
  assert.equal(apiAmount(15000n), "150,00");
  assert.equal(apiAmount(1005n), "10,05");
});
