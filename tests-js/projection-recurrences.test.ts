import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectRecurrences,
  type Spend,
  type RecurrenceInput,
} from "../src/domain/projection-recurrences.ts";

// currentMonth = 2026-11; janela de detecção = ago/set/out de 2026 (os 3 meses
// completos anteriores). horizonte = nov e dez.
const BASE: RecurrenceInput = {
  currentMonth: "2026-11",
  horizonMonths: ["2026-11", "2026-12"],
  decisions: new Map(),
};

function gym(month: string, over: Partial<Spend> = {}): Spend {
  return {
    scope: "cash",
    merchant: "ACADEMIA",
    month,
    day: 5,
    cents: 9900n,
    recurringCategory: true,
    ...over,
  };
}

test("academia em ago/set/out gera nov e dez com nom=cons=9900", () => {
  const out = detectRecurrences(
    [gym("2026-08"), gym("2026-09"), gym("2026-10")],
    BASE,
  );
  assert.equal(out.length, 2);
  assert.deepEqual(
    out.map((r) => [r.month, r.nom, r.cons, r.day, r.quality]),
    [
      ["2026-11", 9900n, 9900n, 5, "estimated"],
      ["2026-12", 9900n, 9900n, 5, "estimated"],
    ],
  );
  assert.deepEqual(
    out.map((r) => r.key),
    ["rec:cash:ACADEMIA:2026-11", "rec:cash:ACADEMIA:2026-12"],
  );
});

test("presente em só 1 dos 3 meses não gera nada", () => {
  const out = detectRecurrences([gym("2026-10")], BASE);
  assert.deepEqual(out, []);
});

test("categoria não recorrente sem marcação não vira previsão", () => {
  const out = detectRecurrences(
    [
      gym("2026-08", { recurringCategory: false }),
      gym("2026-09", { recurringCategory: false }),
      gym("2026-10", { recurringCategory: false }),
    ],
    BASE,
  );
  assert.deepEqual(out, []);
});

test("dismiss nunca gera; confirm gera structural", () => {
  const history = [gym("2026-08"), gym("2026-09"), gym("2026-10")];
  const dismissed = detectRecurrences(history, {
    ...BASE,
    decisions: new Map([["cash\u0000ACADEMIA", "dismiss"]]),
  });
  assert.deepEqual(dismissed, []);

  const confirmed = detectRecurrences(history, {
    ...BASE,
    decisions: new Map([["cash\u0000ACADEMIA", "confirm"]]),
  });
  assert.equal(confirmed.length, 2);
  for (const r of confirmed) assert.equal(r.quality, "structural");
});

test("se já ocorreu no currentMonth, projeta só o mês seguinte", () => {
  const out = detectRecurrences(
    [gym("2026-08"), gym("2026-09"), gym("2026-10"), gym("2026-11")],
    BASE,
  );
  // nov já aconteceu -> só dez entra no horizonte.
  assert.deepEqual(
    out.map((r) => r.month),
    ["2026-12"],
  );
});

test("nom = mediana dos totais mensais; cons = maior total mensal", () => {
  // 3 meses: 9000, 9900, 12000 -> mediana 9900, maior 12000.
  const out = detectRecurrences(
    [
      gym("2026-08", { cents: 9000n }),
      gym("2026-09", { cents: 9900n }),
      gym("2026-10", { cents: 12000n }),
    ],
    BASE,
  );
  assert.equal(out.length, 2);
  for (const r of out) {
    assert.equal(r.nom, 9900n);
    assert.equal(r.cons, 12000n);
  }
});

test("com exatamente 2 meses, nom é a média inteira truncada dos dois", () => {
  // 2 meses: 9000 e 10001 -> média (9000+10001)/2 = 9500 (trunca .5); cons 10001.
  const out = detectRecurrences(
    [gym("2026-09", { cents: 9000n }), gym("2026-10", { cents: 10001n })],
    BASE,
  );
  assert.equal(out.length, 2);
  for (const r of out) {
    assert.equal(r.nom, 9500n);
    assert.equal(r.cons, 10001n);
  }
});

test("day é o dia mais frequente; empate resolve para o menor", () => {
  // ago dia 10, set dia 3, out dia 3 -> dia 3 (mais frequente).
  const freq = detectRecurrences(
    [
      gym("2026-08", { day: 10 }),
      gym("2026-09", { day: 3 }),
      gym("2026-10", { day: 3 }),
    ],
    BASE,
  );
  for (const r of freq) assert.equal(r.day, 3);
  // empate 1x cada em dias 8 e 2 -> menor (2).
  const tie = detectRecurrences(
    [gym("2026-09", { day: 8 }), gym("2026-10", { day: 2 })],
    BASE,
  );
  for (const r of tie) assert.equal(r.day, 2);
});

test("determinístico e ordenado por key", () => {
  const history: Spend[] = [
    gym("2026-08"),
    gym("2026-09"),
    gym("2026-10"),
    { ...gym("2026-08"), merchant: "NETFLIX", scope: "card9" },
    { ...gym("2026-09"), merchant: "NETFLIX", scope: "card9" },
  ];
  const out = detectRecurrences(history, BASE);
  const keys = out.map((r) => r.key);
  assert.deepEqual([...keys].sort(), keys);
});

test("marcada como conta fixa vira previsão mesmo com categoria variável", () => {
  const car = (month: string) =>
    gym(month, { merchant: "FINANCIAMENTO CARRO", day: 4, cents: 140000n, recurringCategory: false });
  const history = [car("2026-08"), car("2026-09"), car("2026-10")];
  assert.deepEqual(detectRecurrences(history, BASE), []);
  const out = detectRecurrences(history, {
    ...BASE,
    decisions: new Map([["cash\u0000FINANCIAMENTO CARRO", "confirm"]]),
  });
  assert.deepEqual(
    out.map((r) => [r.month, r.day, r.nom, r.quality]),
    [
      ["2026-11", 4, 140000n, "structural"],
      ["2026-12", 4, 140000n, "structural"],
    ],
  );
});

test("contas que se repetem: uma por mês e valor parecido; mercado e valor solto não entram", async () => {
  const { monthlyCandidates } = await import("../src/domain/projection-recurrences.ts");
  const car = (month: string, cents = 140000n) =>
    gym(month, { merchant: "CARRO", day: 4, cents, recurringCategory: false });
  const market = (month: string, day: number) =>
    gym(month, { merchant: "MERCADO", day, cents: 30000n, recurringCategory: false });
  const out = monthlyCandidates(
    [
      car("2026-08"),
      car("2026-09", 141000n),
      car("2026-10"),
      // Kiro só em 2 dos 3 meses, no cartão: entra.
      gym("2026-09", { scope: "card-1", merchant: "KIRO", day: 12, cents: 100000n, recurringCategory: false }),
      gym("2026-10", { scope: "card-1", merchant: "KIRO", day: 12, cents: 100000n, recurringCategory: false }),
      // Várias compras por mês: não é conta.
      market("2026-08", 3),
      market("2026-08", 20),
      market("2026-09", 5),
      market("2026-09", 25),
      // Valor muito diferente entre meses: não é conta.
      gym("2026-09", { merchant: "LOJA", cents: 10000n, recurringCategory: false }),
      gym("2026-10", { merchant: "LOJA", cents: 90000n, recurringCategory: false }),
    ],
    "2026-11",
  );
  assert.deepEqual(
    out.map((c) => [c.scope, c.merchant, c.nom, c.day, c.months]),
    [
      ["cash", "CARRO", 140000n, 4, 3],
      ["card-1", "KIRO", 100000n, 12, 2],
    ],
  );
});
