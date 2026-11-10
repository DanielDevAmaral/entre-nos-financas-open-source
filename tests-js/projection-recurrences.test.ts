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

test("categoria não recorrente nunca vira previsão", () => {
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
