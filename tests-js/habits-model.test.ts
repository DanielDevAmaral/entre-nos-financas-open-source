import { test } from "node:test";
import assert from "node:assert/strict";
import { moneyOf } from "../app/copilot/money.ts";
import {
  buildBalanceSummary,
  buildCategoryCreep,
  buildCategoryHistory,
  buildFlowMonths,
  buildHabitDiscoveries,
  buildHabitLevers,
  buildMonthPace,
  buildPlaceStats,
  buildSmallFrequentPlaces,
  buildWeekdayProfile,
} from "../app/insights/habits-model.ts";
import {
  isEverydaySpend,
  weekdayHabits,
  type Spend,
} from "../src/domain/insights.ts";
import { openDatabase } from "../src/server/db.ts";
import { createFromEvent } from "../src/server/recurrence-from-event.ts";
import { readInsights, type InsightsWire } from "../src/server/insights.ts";
import { setupWorld, spend as manualSpend } from "./no-double-count-helpers.ts";

const money = moneyOf(false);

function makeInsightsFixture(overrides: Partial<InsightsWire> = {}): InsightsWire {
  // 2026-11-15 é domingo; 2026-11 tem 30 dias.
  const days = Array.from({ length: 30 }, (_, idx) => {
    if (idx >= 15) return null;
    const day = idx + 1;
    // 2026-11-01 (dom), 07 (sab), 08 (dom), 14 (sab), 15 (dom) -> fins de semana mais caros
    const wd = new Date(
      `2026-11-${String(day).padStart(2, "0")}T12:00:00Z`,
    ).getUTCDay();
    if (day === 3 || day === 10) return "0";
    if (wd === 0 || wd === 6) return "30000"; // R$ 300/dia no fds
    return "5000"; // R$ 50/dia útil
  });

  const months = [
    { month: "2026-05", in: "1000000", out: "700000" },
    { month: "2026-06", in: "1000000", out: "720000" },
    { month: "2026-07", in: "1000000", out: "750000" },
    { month: "2026-08", in: "1000000", out: "1050000" },
    { month: "2026-09", in: "1000000", out: "820000" },
    { month: "2026-10", in: "1000000", out: "1040000" },
    { month: "2026-11", in: "800000", out: "500000" },
  ];

  const categoryMonths = [
    // Alimentação fora acelerou de 400 -> 800
    { month: "2026-05", name: "Alimentação fora", cents: "40000" },
    { month: "2026-06", name: "Alimentação fora", cents: "40000" },
    { month: "2026-07", name: "Alimentação fora", cents: "40000" },
    { month: "2026-08", name: "Alimentação fora", cents: "80000" },
    { month: "2026-09", name: "Alimentação fora", cents: "80000" },
    { month: "2026-10", name: "Alimentação fora", cents: "80000" },
    { month: "2026-11", name: "Alimentação fora", cents: "45000" },
    // Transporte caiu de 300 -> 150
    { month: "2026-05", name: "Transporte", cents: "30000" },
    { month: "2026-06", name: "Transporte", cents: "30000" },
    { month: "2026-07", name: "Transporte", cents: "30000" },
    { month: "2026-08", name: "Transporte", cents: "15000" },
    { month: "2026-09", name: "Transporte", cents: "15000" },
    { month: "2026-10", name: "Transporte", cents: "15000" },
    // Sem categoria deve ser ignorado no creep
    { month: "2026-05", name: "Sem categoria", cents: "1000" },
    { month: "2026-08", name: "Sem categoria", cents: "50000" },
  ];

  return {
    today: "2026-11-15",
    current: true,
    future: false,
    months,
    summary: {
      months: 6,
      avgIn: "1000000",
      avgOut: "800000",
      keptAvg: "200000",
      keptPct: 20,
      best: { month: "2026-05", kept: "300000" },
      negative: ["2026-08", "2026-10"],
    },
    balance: [
      { day: "2026-10-01", cents: "200000" },
      { day: "2026-10-15", cents: "90000" },
      { day: "2026-11-15", cents: "260000" },
    ],
    categories: {
      month: [
        { name: "Alimentação fora", cents: "45000", prev: "25000" },
        { name: "Mercado", cents: "35000", prev: "60000" },
        { name: "Sem categoria", cents: "15000", prev: "5000" },
      ],
      lastMonth: [{ name: "Alimentação fora", cents: "80000", prev: null }],
      quarter: [
        { name: "Alimentação fora", cents: "240000", prev: null },
        { name: "Mercado", cents: "180000", prev: null },
        { name: "Transporte", cents: "45000", prev: null },
      ],
    },
    categoryMonths,
    fixed: { fixed: "300000", everyday: "350000" },
    days,
    places: {
      quarter: [
        {
          merchant: "IFOOD",
          label: "Ifood",
          category: "Alimentação fora",
          visits: 18,
          total: "108000",
          average: "6000",
          last: "2026-11-14",
        },
        {
          merchant: "PADARIA",
          label: "Padaria Central",
          category: "Mercado",
          visits: 12,
          total: "36000",
          average: "3000",
          last: "2026-11-13",
        },
        {
          merchant: "ALUGUEL",
          label: "Aluguel",
          category: "Moradia",
          visits: 3,
          total: "600000",
          average: "200000",
          last: "2026-11-05",
        },
      ],
      year: [],
    },
    ...overrides,
  };
}

test("buildMonthPace: projeta apenas o dia a dia mantendo fixos e respeita mês fechado/início", () => {
  const data = makeInsightsFixture();
  const pace = buildMonthPace(data)!;
  assert.equal(pace.elapsedDays, 15);
  assert.equal(pace.totalDays, 30);
  // fixo = 300000, dia a dia = 350000 em 15 de 30 dias -> projeta 700000 + 300000 = 1000000
  assert.equal(pace.projectedEverydayCents, 700000n);
  assert.equal(pace.projectedTotalCents, 1000000n);
  assert.equal(pace.diffVsAvgCents, 200000n);
  assert.equal(pace.pctVsAvg, 25);

  assert.equal(buildMonthPace(makeInsightsFixture({ current: false })), null);
  assert.equal(
    buildMonthPace(
      makeInsightsFixture({
        today: "2026-11-04",
        days: Array.from({ length: 30 }, (_, i) => (i < 4 ? "5000" : null)),
      }),
    ),
    null,
  );
});

test("buildWeekdayProfile: calcula dias sem gastar, fim de semana vs dias úteis e pico", () => {
  const profile = buildWeekdayProfile(makeInsightsFixture());
  assert.equal(profile.elapsedDays, 15);
  assert.equal(profile.zeroSpendDays, 2);
  assert.equal(profile.activeDays, 13);
  assert.equal(profile.weekendAvgCents, 30000n);
  assert.ok(profile.weekdayAvgCents < profile.weekendAvgCents);
  assert.ok(profile.heaviestWeekday !== null);
  assert.equal(profile.peakDay?.cents, 30000n);
});

test("buildCategoryCreep: detecta alta e queda entre janelas fechadas ignorando mês atual e Sem categoria", () => {
  const creep = buildCategoryCreep(makeInsightsFixture());
  assert.deepEqual(creep.previousMonths, ["2026-05", "2026-06", "2026-07"]);
  assert.deepEqual(creep.recentMonths, ["2026-08", "2026-09", "2026-10"]);
  assert.equal(creep.risers.length, 1);
  assert.equal(creep.risers[0]?.name, "Alimentação fora");
  assert.equal(creep.risers[0]?.deltaCents, 40000n);
  assert.equal(creep.risers[0]?.pct, 100);
  assert.equal(creep.fallers.length, 1);
  assert.equal(creep.fallers[0]?.name, "Transporte");
  assert.equal(creep.fallers[0]?.deltaCents, -15000n);
});

test("buildSmallFrequentPlaces e buildPlaceStats: identificam gastos formiguinha e frequência", () => {
  const data = makeInsightsFixture();
  const small = buildSmallFrequentPlaces(data.places.quarter, 3);
  assert.deepEqual(
    small.places.map((p) => p.merchant),
    ["IFOOD", "PADARIA"],
  );
  assert.equal(small.totalVisits, 30);
  assert.equal(small.totalCents, 144000n);
  assert.equal(small.monthlyAvgCents, 48000n);
  assert.equal(small.quarterCutSavingsMonthly, 12000n);

  const stats = buildPlaceStats(data.places.quarter[0]!, "quarter");
  assert.equal(stats.daysBetween, 5);
  assert.equal(stats.frequencyLabel, "~1x por semana");
  assert.equal(stats.annualCents, 432000n);
});

test("buildCategoryHistory, buildFlowMonths e buildBalanceSummary", () => {
  const data = makeInsightsFixture();
  const history = buildCategoryHistory(data, "Alimentação fora", 6);
  assert.equal(history.points.length, 6);
  assert.equal(history.points.at(-1)?.isCurrent, true);
  assert.ok(history.closedAvgCents > 0n);

  const flow = buildFlowMonths(data, "sem");
  assert.equal(flow.closedCount, 5);
  assert.equal(flow.positiveCount, 3);
  assert.equal(flow.negativeCount, 2);
  assert.equal(flow.bestMonth?.month, "2026-06");
  assert.equal(flow.tightestMonth?.month, "2026-08");

  const bal = buildBalanceSummary(data.balance)!;
  assert.equal(bal.lowest.day, "2026-10-15");
  assert.equal(bal.lowest.cents, 90000n);
  assert.equal(bal.latest.cents, 260000n);
  assert.equal(bal.deltaCents, 60000n);
  assert.equal(buildBalanceSummary(data.balance.slice(0, 1)), null);
});

test("buildHabitDiscoveries e buildHabitLevers: produzem descobertas acionáveis e alavancas reais", () => {
  const data = makeInsightsFixture();
  const discoveries = buildHabitDiscoveries(data, money);
  const ids = new Set(discoveries.map((d) => d.id));
  assert.ok(ids.has("pace"));
  assert.ok(ids.has("creep"));
  assert.ok(ids.has("small_frequent"));
  assert.ok(ids.has("month_up"));
  assert.ok(ids.has("month_down"));
  assert.ok(ids.has("weekday"));
  assert.ok(ids.has("fixed_room"));
  assert.ok(ids.has("consistency"));
  assert.ok(ids.has("uncategorized"));

  const levers = buildHabitLevers(data);
  assert.ok(levers.some((l) => l.id === "everyday"));
  assert.ok(levers.some((l) => l.id === "place:IFOOD"));
  assert.ok(levers.some((l) => l.id === "cat:Alimentação fora"));
});

test("isEverydaySpend: exclui conta fixa e parcela, mantém gasto avulso", () => {
  const fixedEvents = new Set(["ev-fixa"]);
  assert.equal(
    isEverydaySpend({ eventId: "ev-fixa", installment: false }, fixedEvents),
    false,
  );
  assert.equal(
    isEverydaySpend({ eventId: "ev-avulsa", installment: true }, fixedEvents),
    false,
  );
  assert.equal(
    isEverydaySpend({ eventId: "ev-avulsa", installment: false }, fixedEvents),
    true,
  );
  assert.equal(
    isEverydaySpend({ eventId: null }, fixedEvents),
    true,
  );
});

test("weekdayHabits: conta fixa ou pico isolado no domingo dia 1 não infla o domingo típico", () => {
  const fixedEvents = new Set(["ev-aluguel"]);
  // Janela de 28 dias: 2026-11-01 (domingo) até 2026-11-28 (sábado)
  const spend: (Spend & { installment?: boolean })[] = [
    // Aluguel fixo caindo no domingo dia 1 (deve ser totalmente ignorado)
    {
      date: "2026-11-01",
      cents: 350000n,
      merchant: "ALUGUEL",
      categoryName: "Moradia",
      eventId: "ev-aluguel",
    },
    // Compra avulsa pontual grande no domingo 08/11 (pico isolado descartado do typical)
    {
      date: "2026-11-08",
      cents: 200000n,
      merchant: "LOJA",
      categoryName: "Casa",
      eventId: null,
    },
    // Domingo habitual baixo nos outros domingos
    {
      date: "2026-11-15",
      cents: 2000n,
      merchant: "PADARIA",
      categoryName: "Mercado",
      eventId: null,
    },
    {
      date: "2026-11-22",
      cents: 2000n,
      merchant: "PADARIA",
      categoryName: "Mercado",
      eventId: null,
    },
    // Gasto pequeno nos dias úteis (~R$ 20/dia)
    {
      date: "2026-11-03",
      cents: 2000n,
      merchant: "CAFE",
      categoryName: "Mercado",
      eventId: null,
    },
    {
      date: "2026-11-10",
      cents: 2000n,
      merchant: "CAFE",
      categoryName: "Mercado",
      eventId: null,
    },
  ];

  const habits = weekdayHabits(spend, {
    today: "2026-11-28",
    fixedEvents,
    windowDays: 90,
  });
  const sunday = habits.weekdays[0]!;
  assert.equal(sunday.count, 4);
  // Sem aluguel (fixa) e descartando o pico de 200000n, sobram (0 + 2000 + 2000) / 3 = 1333n
  assert.equal(sunday.typical, 1333n);
  assert.equal(habits.heaviest, null);
});

test("weekdayHabits: detecta sábado como dia mais pesado quando há padrão recorrente", () => {
  const spend: Spend[] = [
    { date: "2026-11-01", cents: 2000n, merchant: "A", categoryName: null, eventId: null },
    { date: "2026-11-07", cents: 25000n, merchant: "B", categoryName: null, eventId: null },
    { date: "2026-11-14", cents: 26000n, merchant: "B", categoryName: null, eventId: null },
    { date: "2026-11-21", cents: 24000n, merchant: "B", categoryName: null, eventId: null },
    { date: "2026-11-28", cents: 25000n, merchant: "B", categoryName: null, eventId: null },
    { date: "2026-11-03", cents: 2000n, merchant: "C", categoryName: null, eventId: null },
  ];
  const habits = weekdayHabits(spend, {
    today: "2026-11-28",
    fixedEvents: new Set(),
    windowDays: 90,
  });
  assert.equal(habits.heaviest, 6);
  assert.ok(habits.weekdays[6]!.typical >= 24000n);
});

test("readInsights: expõe everydayDays sem contas fixas e weekdayHabits alinhado com servidor", async () => {
  const db = await openDatabase();
  try {
    const w = await setupWorld(db, "weekday-habits", "2026-11-15");
    // Cria uma série de conta fixa vinculada a um evento no domingo dia 01/11
    const fixedEventId = await manualSpend(w, {
      date: "2026-11-01",
      description: "ALUGUEL",
      cents: 250000,
      category: w.housing,
    });
    await createFromEvent(db, w.user, {
      event_id: fixedEventId,
      frequency: "month",
      confirm: true,
      today: "2026-11-15",
    });
    // Gasto avulso no dia 01/11 e no dia 07/11
    await manualSpend(w, {
      date: "2026-11-01",
      description: "PADARIA",
      cents: 3500,
      category: w.market,
    });
    await manualSpend(w, {
      date: "2026-11-07",
      description: "MERCADO",
      cents: 12000,
      category: w.market,
    });

    const insights = await readInsights(db, w.user, { today: "2026-11-15" });
    // Dia 1: total inclui aluguel + padaria; everydayDays tem só a padaria
    assert.equal(insights.days[0], 253500n);
    assert.equal(insights.everydayDays?.[0], 3500n);
    assert.equal(insights.everydayDays?.[6], 12000n);
    assert.equal(insights.weekdayHabits?.weekdays[0]?.total, 3500n);
    assert.equal(insights.weekdayHabits?.heaviest, null);
  } finally {
    await db.close();
  }
});
