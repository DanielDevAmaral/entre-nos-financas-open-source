import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { openDatabase, asUser } from "../src/server/db.ts";
import { createFamily, issueSession, identity } from "../src/server/auth.ts";
import {
  balanceSeries,
  categoryPeriods,
  dailySpend,
  fixedSplit,
  monthSummary,
  places,
  type Spend,
} from "../src/domain/insights.ts";
import { readInsights } from "../src/server/insights.ts";
import { daysReading, inOutReading, placesReading, sortPlaces } from "../app/insights/model.ts";
import { moneyOf } from "../app/copilot/money.ts";

const TODAY = "2026-11-11";
const s = (
  date: string,
  reais: number,
  merchant: string,
  categoryName: string | null = null,
  eventId: string | null = null,
): Spend => ({
  date,
  cents: BigInt(reais * 100),
  merchant,
  categoryName,
  eventId,
});

test("monthSummary: médias só dos meses fechados, sobra e melhor mês", () => {
  const months = [
    { month: "2026-09", in: 2000000n, out: 1800000n },
    { month: "2026-10", in: 2000000n, out: 1600000n },
    { month: "2026-11", in: 500000n, out: 900000n },
  ];
  const r = monthSummary(months, "2026-11")!;
  assert.equal(r.months, 2);
  assert.equal(r.avgIn, 2000000n);
  assert.equal(r.avgOut, 1700000n);
  assert.equal(r.keptAvg, 300000n);
  assert.equal(r.keptPct, 15);
  assert.deepEqual(r.best, { month: "2026-10", kept: 400000n });
  assert.equal(monthSummary([{ month: "2026-11", in: 1n, out: 0n }], "2026-11"), null);
});

test("categoryPeriods: este mês contra os mesmos dias do mês passado", () => {
  const spend = [
    s("2026-11-03", 300, "IFOOD", "Alimentação fora"),
    s("2026-10-05", 100, "IFOOD", "Alimentação fora"),
    s("2026-10-25", 900, "IFOOD", "Alimentação fora"), // depois do dia 11: fora da comparação
    s("2026-08-10", 50, "UBER", "Transporte"),
  ];
  const r = categoryPeriods(spend, TODAY);
  assert.deepEqual(r.month, [{ name: "Alimentação fora", cents: 30000n, prev: 10000n }]);
  assert.deepEqual(r.lastMonth, [{ name: "Alimentação fora", cents: 100000n, prev: null }]);
  assert.deepEqual(
    r.quarter.map((c) => c.name),
    ["Alimentação fora", "Transporte"],
  );
});

test("4a: fixedSplit conta como fixo só o evento de conta fixa, nunca a categoria; dailySpend e places", () => {
  const spend = [
    s("2026-11-05", 2900, "ALUGUEL", "Moradia", "ev-aluguel"),
    s("2026-11-05", 40, "IFOOD", "Alimentação fora"),
    s("2026-11-07", 60, "IFOOD", "Alimentação fora"),
    // Mesma categoria do aluguel, mas sem série: é dia a dia.
    s("2026-11-08", 100, "REFORMA", "Moradia", "ev-reforma"),
    s("2026-09-07", 30, "IFOOD", null),
  ];
  assert.deepEqual(fixedSplit(spend, { month: "2026-11", fixedEvents: new Set(["ev-aluguel"]) }), {
    fixed: 290000n,
    everyday: 20000n,
  });
  const days = dailySpend(spend, TODAY);
  assert.equal(days.length, 30);
  assert.equal(days[4], 294000n);
  assert.equal(days[5], 0n);
  assert.equal(days[11], null, "depois de hoje fica vazio");
  const list = places(spend, "2026-09-01");
  assert.deepEqual(list[1], {
    merchant: "IFOOD",
    category: "Alimentação fora",
    visits: 3,
    total: 13000n,
    average: 4333n,
    last: "2026-11-07",
  });
});

test("balanceSeries: soma as contas a partir do saldo inicial de cada uma", () => {
  const out = balanceSeries({
    from: "2026-11-01",
    to: "2026-11-04",
    accounts: [
      { id: "a", openingCents: 100000n, openingDate: "2026-10-01" },
      { id: "b", openingCents: 50000n, openingDate: "2026-11-03" },
    ],
    moves: [
      { account: "a", date: "2026-10-15", cents: -20000n },
      { account: "a", date: "2026-11-02", cents: -10000n },
      { account: "b", date: "2026-11-04", cents: 5000n },
    ],
  });
  assert.deepEqual(
    out.map((p) => [p.day, p.cents]),
    [
      ["2026-11-01", 80000n],
      ["2026-11-02", 70000n],
      ["2026-11-03", 120000n],
      ["2026-11-04", 125000n],
    ],
  );
});

test("leituras: meses no negativo, dia da semana que pesa e compras pequenas", () => {
  const money = moneyOf(false);
  const wire = {
    today: TODAY,
    months: [
      { month: "2026-09", in: "100", out: "200" },
      { month: "2026-10", in: "300", out: "100" },
      { month: "2026-11", in: "0", out: "900" },
    ],
    days: Array.from({ length: 30 }, (_, i) => (i < 11 ? (i === 6 ? "90000" : "10000") : null)),
  } as never;
  assert.equal(inOutReading(wire, "tri"), "Saiu mais do que entrou em Set.");
  // 07/11/2026 é sábado.
  assert.match(daysReading(wire, money), /^Os sábados pesam mais: em média R\$ 800,00/);
  const list = [
    { merchant: "IFOOD", label: "Ifood", category: null, visits: 30, total: "174000", average: "5800", last: "2026-11-10" },
    { merchant: "ALUGUEL", label: "Aluguel", category: null, visits: 3, total: "870000", average: "290000", last: "2026-11-05" },
  ];
  assert.deepEqual(sortPlaces(list, "visits").map((p) => p.merchant), ["IFOOD", "ALUGUEL"]);
  assert.deepEqual(sortPlaces(list, "total").map((p) => p.merchant), ["ALUGUEL", "IFOOD"]);
  assert.equal(placesReading(list, money), "Ifood soma R$ 1.740,00: muitas compras pequenas, 30 vezes no período.");
});

test("readInsights: lê meses, gastos, lugares e saldo da família", async () => {
  const db = await openDatabase();
  try {
    const email = "insights@example.invalid";
    await createFamily(db, { email, name: "I", password: "SenhaFicticia!2026", familyName: "I" });
    const userId = (await db.query<{ id: string }>("SELECT id FROM users WHERE email=$1", [email])).rows[0].id;
    const user = (await identity(db, await issueSession(db, userId)))!;
    const bank = randomUUID();
    await asUser(db, user.userId, (tx) =>
      tx.query(
        "INSERT INTO accounts(id,household_id,name,institution,currency,kind,opening_cents,opening_date,created_by) VALUES($1,$2,'Corrente','Inst','BRL','checking',100000,'2026-10-01',$3)",
        [bank, user.familyId, user.userId],
      ),
    );
    const event = (date: string, kind: "expense" | "income", cents: number, description: string) =>
      asUser(db, user.userId, async (tx) => {
        const id = randomUUID();
        const signed = kind === "expense" ? -cents : cents;
        await tx.query(
          `INSERT INTO economic_events(id,household_id,account_id,kind,transaction_date,description,original_description,amount_cents,currency,created_by)
           VALUES($1,$2,$3,$4,$5,$6,$6,$7,'BRL',$8)`,
          [id, user.familyId, bank, kind, date, description, signed, user.userId],
        );
        await tx.query(
          `INSERT INTO ledger_entries(id,household_id,event_id,account_id,nominal,currency,amount_cents,transaction_date)
           VALUES($1,$2,$3,$4,NULL,'BRL',$6,$8),($5,$2,$3,NULL,$9,'BRL',$7,$8)`,
          [randomUUID(), user.familyId, id, bank, randomUUID(), signed, -signed, date, kind],
        );
      });
    await event("2026-10-05", "income", 500000, "SALARIO");
    await event("2026-10-10", "expense", 4000, "IFOOD");
    await event("2026-11-03", "expense", 6000, "IFOOD");

    const r = await readInsights(db, user, { today: TODAY });
    assert.equal(r.months.length, 12);
    assert.deepEqual(r.months.at(-2), { month: "2026-10", in: 500000n, out: 4000n });
    assert.equal(r.summary?.best.month, "2026-10");
    assert.equal(r.places.quarter[0].visits, 2);
    assert.equal(r.places.quarter[0].label, "Ifood");
    assert.equal(r.days[2], 6000n);
    assert.equal(r.balance[0].day, "2026-10-01");
    assert.equal(r.balance.at(-1)?.cents, 100000n + 500000n - 4000n - 6000n);
  } finally {
    await db.close();
  }
});
