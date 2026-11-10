import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { openDatabase, asUser } from "../src/server/db.ts";
import {
  createFamily,
  issueSession,
  identity,
  type Identity,
} from "../src/server/auth.ts";
import { readProjection } from "../src/server/projection.ts";
import { everydayFlows, weeklyRate } from "../src/domain/everyday.ts";
import type { CycleVersion } from "../src/domain/card-competence.ts";

test("weeklyRate: menos de 4 semanas não estima", () => {
  assert.equal(weeklyRate([]), null);
  assert.equal(weeklyRate([200n, 220n, 190n]), null);
  assert.equal(weeklyRate([0n, 0n, 0n, 0n, 0n, 200n, 220n, 190n]), null);
});

test("weeklyRate: mediana e média sobre 4 semanas", () => {
  assert.deepEqual(weeklyRate([200n, 220n, 190n, 210n]), {
    nom: 205n,
    cons: 205n,
  });
});

test("weeklyRate: semana atípica pesa no conservador, não no nominal", () => {
  assert.deepEqual(
    weeklyRate([180n, 200n, 210n, 190n, 350n, 200n, 220n, 205n]),
    { nom: 202n, cons: 219n },
  );
});

test("weeklyRate: conta a partir da primeira semana com gasto", () => {
  assert.deepEqual(weeklyRate([0n, 0n, 200n, 220n, 190n, 210n, 205n, 215n]), {
    nom: 207n,
    cons: 207n,
  });
});

const cycle: CycleVersion = {
  closing_day: 21,
  due_day: 1,
  due_month_offset: 1,
  valid_from: "2026-01-01",
  valid_until: null,
};

test("everydayFlows: dia a dia em conta e na fatura certa do cartão", () => {
  const flows = everydayFlows({
    today: "2026-11-05",
    horizonEnd: "2027-01-04",
    cash: { nom: 70n, cons: 70n },
    cards: new Map([
      ["card", { rate: { nom: 140n, cons: 140n }, versions: [cycle] }],
    ]),
  });
  assert.ok(flows.every((f) => f.key.startsWith("day:")));
  const cash = flows.filter((f) => !f.key.startsWith("day:card:"));
  assert.equal(cash.length, 60);
  assert.equal(
    cash.reduce((sum, f) => sum + f.cons.cents, 0n),
    600n,
  );
  // Cartão: fluxo próprio no vencimento, separado da fatura.
  const card = new Map(
    flows
      .filter((f) => f.key.startsWith("day:card:"))
      .map((f) => [f.key, f] as const),
  );
  assert.equal(card.size, 2);
  const dec = card.get("day:card:card:2026-12");
  assert.equal(dec?.nom.cents, 320n);
  assert.equal(dec?.nom.date, "2026-12-01");
  assert.equal(dec?.quality, "estimated");
  assert.equal(card.get("day:card:card:2027-01")?.nom.cents, 600n);
});

test("everydayFlows: cartão sem ciclo vigente cai no caixa do mesmo dia", () => {
  const flows = everydayFlows({
    today: "2026-11-05",
    horizonEnd: "2026-11-07",
    cash: null,
    cards: new Map([
      ["card", { rate: { nom: 70n, cons: 140n }, versions: [] }],
    ]),
  });
  assert.ok(flows.every((f) => !f.key.startsWith("day:card:")));
  assert.deepEqual(
    flows.map((f) => [f.nom.cents, f.cons.cents]),
    [
      [10n, 20n],
      [10n, 20n],
    ],
  );
});

const TODAY = "2026-11-09";
const WEEK_DAYS = [
  "2026-09-16",
  "2026-09-23",
  "2026-09-30",
  "2026-10-07",
  "2026-10-14",
  "2026-10-21",
  "2026-10-28",
  "2026-11-04",
];

async function setup(db: PGlite, tag: string) {
  const email = `everyday-${tag}@example.invalid`;
  await createFamily(db, {
    email,
    name: `Família ${tag}`,
    password: "SenhaFicticia!2026",
    familyName: `Família ${tag}`,
  });
  const userId = (
    await db.query<{ id: string }>("SELECT id FROM users WHERE email=$1", [
      email,
    ])
  ).rows[0].id;
  const user = (await identity(db, await issueSession(db, userId)))!;
  const run = (sql: string, params: unknown[] = []) =>
    asUser(db, user.userId, (tx) => tx.query(sql, params));
  const bank = randomUUID();
  await run(
    "INSERT INTO accounts(id,household_id,name,institution,currency,kind,opening_cents,opening_date,created_by,balance_confirmed_cents,balance_confirmed_at) VALUES($1,$2,'Corrente','Inst','BRL','checking',0,'2025-12-31',$3,500000,$4)",
    [bank, user.familyId, user.userId, TODAY],
  );
  const rule = randomUUID();
  const item = randomUUID();
  await run(
    `INSERT INTO income_rules(id,household_id,account_id,label,match_text,day,expected_cents,effective_month,created_by)
     VALUES($1,$2,$3,'Salário','SALARIO',20,600000,'2026-01-01',$4)`,
    [rule, user.familyId, bank, user.userId],
  );
  await run(
    `INSERT INTO monthly_items(id,household_id,month,label,purpose,currency,planned_cents,status,created_by)
     VALUES($1,$2,'2026-11-01','Salário','income','BRL',600000,'open',$3)`,
    [item, user.familyId, user.userId],
  );
  await run(
    `INSERT INTO income_occurrences(id,household_id,rule_id,pay_month,expected_date,budget_month,monthly_item_id,state)
     VALUES($1,$2,$3,'2026-11-01','2026-11-20','2026-11-01',$4,'planned')`,
    [randomUUID(), user.familyId, rule, item],
  );
  return { user, bank, run };
}

async function spendWeekly(
  db: PGlite,
  f: { user: Identity; bank: string },
  p: { cents: number; categoryId?: string },
) {
  for (const [i, date] of WEEK_DAYS.entries()) {
    const eventId = randomUUID();
    const description = `LOJA${"ABCDEFGH"[i]} SEMANAL`;
    await asUser(db, f.user.userId, async (tx) => {
      await tx.query(
        `INSERT INTO economic_events(id,household_id,account_id,kind,transaction_date,description,original_description,amount_cents,currency,category_id,created_by)
         VALUES($1,$2,$3,'expense',$4,$5,$5,$6,'BRL',$7,$8)`,
        [
          eventId,
          f.user.familyId,
          f.bank,
          date,
          description,
          -p.cents,
          p.categoryId ?? null,
          f.user.userId,
        ],
      );
      await tx.query(
        `INSERT INTO ledger_entries(id,household_id,event_id,account_id,nominal,currency,amount_cents,transaction_date)
         VALUES($1,$2,$3,$4,NULL,'BRL',$7,$8),($5,$2,$3,NULL,'expense','BRL',$6,$8)`,
        [
          randomUUID(),
          f.user.familyId,
          eventId,
          f.bank,
          randomUUID(),
          p.cents,
          -p.cents,
          date,
        ],
      );
    });
  }
}

test("coletor: o ritmo semanal desconta o dia a dia até o fim do horizonte", async () => {
  const db = await openDatabase();
  try {
    const low = await setup(db, "baixo");
    const high = await setup(db, "alto");
    await spendWeekly(db, low, { cents: 7000 });
    await spendWeekly(db, high, { cents: 14000 });
    const a = await readProjection(db, low.user, { today: TODAY, copilot: true });
    const b = await readProjection(db, high.user, { today: TODAY, copilot: true });

    const days = a.flows.filter((f) => f.key.startsWith("day:"));
    assert.equal(a.horizonEnd, "2026-12-10");
    assert.equal(days.length, 31);
    assert.equal(
      days.reduce((sum, f) => sum + f.cons.cents, 0n),
      31000n,
    );
    assert.notEqual(a.shown, null);
    assert.notEqual(b.shown, null);
    // O número mostrado é o ponto mais baixo (véspera do salário, 20/11):
    // a diferença entre 2000/dia e 1000/dia vale os dias até esse ponto.
    const daysToLow = BigInt(
      (Date.parse(a.low.cons.day) - Date.parse(TODAY)) / 86_400_000,
    );
    assert.equal(a.low.cons.day, "2026-11-19");
    assert.equal((a.shown as bigint) - (b.shown as bigint), 1000n * daysToLow);

    const everydayGaps = a.gaps.filter((g) => g.key.startsWith("day:"));
    assert.equal(everydayGaps.length, 0);
    assert.equal(a.gaps.filter((g) => g.key === "everyday").length, 1);
    assert.ok(a.names.labelByKey.get(days[0].key) === "Gasto do dia a dia");
  } finally {
    await db.close();
  }
});

test("coletor: categoria com item em aberto no mês não entra no ritmo", async () => {
  const db = await openDatabase();
  try {
    const planned = await setup(db, "plano");
    const free = await setup(db, "livre");
    for (const f of [planned, free]) {
      const categoryId = randomUUID();
      await f.run(
        "INSERT INTO categories(id,household_id,name,essential) VALUES($1,$2,'Mercado',true)",
        [categoryId, f.user.familyId],
      );
      await spendWeekly(db, f, { cents: 7000, categoryId });
      if (f === planned)
        await f.run(
          `INSERT INTO monthly_items(id,household_id,month,label,purpose,currency,planned_cents,category_id,status,created_by)
           VALUES($1,$2,'2026-11-01','Mercado do mês','expense','BRL',80000,$3,'open',$4)`,
          [randomUUID(), f.user.familyId, categoryId, f.user.userId],
        );
    }
    const withPlan = await readProjection(db, planned.user, { today: TODAY, copilot: true });
    const withoutPlan = await readProjection(db, free.user, { today: TODAY, copilot: true });
    assert.equal(
      withPlan.flows.filter((f) => f.key.startsWith("day:")).length,
      0,
    );
    assert.equal(withPlan.state, "INDETERMINADO");
    assert.equal(
      withoutPlan.flows.filter((f) => f.key.startsWith("day:")).length,
      31,
    );
  } finally {
    await db.close();
  }
});

test("coletor: sem histórico suficiente é lacuna sem teto e sem número", async () => {
  const db = await openDatabase();
  try {
    const f = await setup(db, "vazio");
    const report = await readProjection(db, f.user, { today: TODAY, copilot: true });
    assert.equal(report.state, "INDETERMINADO");
    assert.equal(report.shown, null);
    const gap = report.gaps.find((g) => g.key === "everyday:sem-historico");
    assert.ok(gap);
    assert.equal(gap.impact, "unbounded");
  } finally {
    await db.close();
  }
});
