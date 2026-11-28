import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, openDatabase } from "../src/server/db.ts";
import { MANUAL_INCOME_NOTE } from "../src/domain/income-detection.ts";
import {
  attachSettledBillPayments,
  reconcileBill,
} from "../src/domain/projection-bills.ts";
import { reconcile } from "../src/domain/projection-reconcile.ts";
import { confirmIncomeMatch } from "../src/server/income-sync.ts";
import { createManualEvent } from "../src/server/manual.ts";
import { readIncomeFlags } from "../src/server/copilot-reads.ts";
import {
  readProjection,
  readProjectionMonth,
} from "../src/server/projection.ts";
import {
  readManualIncomeReceipts,
  readReceipts,
} from "../src/server/projection-reads-plan.ts";
import { checkItem, readRoutine, saveItem } from "../src/server/routine.ts";
import { analyzeMonth } from "../app/month-analysis.ts";
import { cashCard } from "../app/month/cash.ts";
import { heroProps } from "../app/month/hero.ts";
import { wireToView } from "../app/projection-view.ts";
import {
  addCredit,
  analyze,
  incomeItem,
  makeWorld,
  pick,
  saveRule,
  snap,
  type World,
} from "./income-baseline-helpers.ts";

async function addIncomeEvent(w: World, date: string, description: string, amount: string) {
  const category = (
    await w.db.query<{ id: string }>(
      "SELECT id FROM categories WHERE household_id=$1 LIMIT 1",
      [w.u.familyId],
    )
  ).rows[0].id;
  return createManualEvent(w.db, w.u, {
    account_id: w.account,
    date,
    description,
    amount,
    kind: "income",
    category_id: category,
    counter_account_id: null,
    counter_currency: null,
    counter_amount: null,
    related_event_id: null,
  }) as Promise<string>;
}

let db: PGlite;
before(async () => {
  db = await openDatabase();
});
after(async () => {
  await db.close();
});

test("1. múltiplos créditos compatíveis: preserva receipts e expõe candidatos em income_receipts", async () => {
  const w = await makeWorld(db, "multi-credit");
  await saveRule(w, { effective_month: "2026-10" });
  const c1 = await addCredit(w, {
    date: "2026-11-20",
    cents: 400000,
    description: "EMPREGADOR TESTE 13O",
  });
  const c2 = await addCredit(w, {
    date: "2026-11-25",
    cents: 800000,
    description: "EMPREGADOR TESTE SALARIO",
  });
  await analyze(w);

  const nov = await readRoutine(db, w.u, "2026-11");
  assert.deepEqual(nov.receipts, [
    {
      label: "Salário",
      expected_date: "2026-11-25",
      received_date: null,
      budget_month: "2026-12-01",
      state: "review",
      note: "Mais de um crédito compatível: escolha o recebimento correto.",
      amount_cents: null,
    },
  ]);

  assert.equal(nov.income_receipts.length, 1);
  const r = nov.income_receipts[0];
  assert.equal(r.same_month, false);
  assert.equal(r.state, "review");
  assert.equal(r.budget_month, "2026-12-01");
  assert.deepEqual(
    r.candidates.map((c) => c.id),
    [c2, c1],
  );
});

test("2. confirmIncomeMatch valida permissões/escopo, confirma escolha manual e sobrevive a analyzeBanks", async () => {
  const w = await makeWorld(db, "confirm-manual");
  await saveRule(w, { effective_month: "2026-10" });
  const bonus = await addCredit(w, {
    date: "2026-11-20",
    cents: 400000,
    description: "EMPREGADOR TESTE 13O",
  });
  const salary = await addCredit(w, {
    date: "2026-11-25",
    cents: 800000,
    description: "EMPREGADOR TESTE SALARIO",
  });
  await analyze(w);

  const novBefore = await readRoutine(db, w.u, "2026-11");
  const occId = novBefore.income_receipts[0].occurrence_id;

  await assert.rejects(() =>
    confirmIncomeMatch(
      db,
      { ...w.u, role: "reader" },
      { occurrence_id: occId, bank_transaction_id: salary },
    ),
  );

  const otherMonthCredit = await addCredit(w, {
    date: "2026-10-23",
    cents: 800000,
    description: "EMPREGADOR TESTE",
  });
  await assert.rejects(() =>
    confirmIncomeMatch(db, w.u, {
      occurrence_id: occId,
      bank_transaction_id: otherMonthCredit,
    }),
  );

  await confirmIncomeMatch(db, w.u, {
    occurrence_id: occId,
    bank_transaction_id: salary,
  });

  const eventsCount = (
    await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM economic_events WHERE household_id=$1",
      [w.u.familyId],
    )
  ).rows[0].n;
  assert.equal(eventsCount, 0);

  // Re-analisar o banco mantém a escolha manual do usuário mesmo com 2 créditos no mês.
  await analyze(w);
  const row = pick(await snap(w), "2026-11");
  assert.equal(row.state, "detected");
  assert.equal(row.bank_transaction_id, salary);
  assert.notEqual(row.bank_transaction_id, bonus);
  assert.equal(row.note, MANUAL_INCOME_NOTE);
});

test("3. confirmIncomeMatch vincula o item do planejamento quando o crédito já tem event_id", async () => {
  const w = await makeWorld(db, "confirm-event");
  await saveRule(w, { effective_month: "2026-10" });
  const salary = await addCredit(w, {
    date: "2026-11-24",
    cents: 800000,
    description: "EMPREGADOR TESTE ADIANTADO",
  });
  const eventId = await addIncomeEvent(
    w,
    "2026-11-24",
    "EMPREGADOR TESTE ADIANTADO",
    "8000,00",
  );
  await db.query(
    "UPDATE bank_transactions SET status='recorded', event_id=$1 WHERE id=$2",
    [eventId, salary],
  );
  await analyze(w);

  const nov = await readRoutine(db, w.u, "2026-11");
  const occId = nov.income_receipts[0].occurrence_id;
  await confirmIncomeMatch(db, w.u, {
    occurrence_id: occId,
    bank_transaction_id: salary,
  });

  const decItem = await incomeItem(w, "2026-12");
  assert.equal(decItem.status, "done");
  assert.equal(decItem.event_id, eventId);
  assert.equal(decItem.paid_cents, "800000");

  const eventsCount = (
    await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM economic_events WHERE household_id=$1",
      [w.u.familyId],
    )
  ).rows[0].n;
  assert.equal(eventsCount, 1);
});

test("4. projeção e Copiloto deixam de contar recebimento já pago, vinculado ou confirmado", async () => {
  // (a) Item marcado como done manualmente via checkItem
  const wDone = await makeWorld(db, "settled-done");
  await saveRule(wDone, { effective_month: "2026-10" });
  await addCredit(wDone, {
    date: "2026-11-24",
    cents: 800000,
    description: "EMPREGADOR TESTE",
  });
  await analyze(wDone);

  const beforeProj = await readProjection(db, wDone.u, { today: "2026-11-20" });
  assert.equal(beforeProj.nextIncomeDate, "2026-11-25");

  const decItem = await incomeItem(wDone, "2026-12");
  await checkItem(db, wDone.u, {
    id: decItem.id,
    version: decItem.version,
    status: "done",
    amount: "8000,00",
    date: "2026-11-24",
  });

  const receiptsAfterDone = await asUser(db, wDone.u.userId, (tx) =>
    readReceipts(tx, wDone.u.familyId, "2026-11-20"),
  );
  assert.equal(
    receiptsAfterDone.some((r) => r.expected === "2026-11-25"),
    false,
  );
  const afterDoneProj = await readProjection(db, wDone.u, {
    today: "2026-11-20",
  });
  assert.equal(afterDoneProj.nextIncomeDate, "2026-12-25");
  const flagsDone = await asUser(db, wDone.u.userId, (tx) =>
    readIncomeFlags(tx, { familyId: wDone.u.familyId, today: "2026-11-28" }),
  );
  assert.equal(flagsDone.receiptLate?.expectedDate !== "2026-11-25", true);

  // (b) Crédito matched em review já tem event_id no extrato
  const wEvent = await makeWorld(db, "settled-bt-event");
  await saveRule(wEvent, { effective_month: "2026-10" });
  const novCredit = await addCredit(wEvent, {
    date: "2026-11-24",
    cents: 800000,
    description: "EMPREGADOR TESTE",
  });
  const evId = await addIncomeEvent(
    wEvent,
    "2026-11-24",
    "EMPREGADOR TESTE",
    "8000,00",
  );
  await db.query(
    "UPDATE bank_transactions SET status='recorded', event_id=$1 WHERE id=$2",
    [evId, novCredit],
  );
  await analyze(wEvent);

  const receiptsEvent = await asUser(db, wEvent.u.userId, (tx) =>
    readReceipts(tx, wEvent.u.familyId, "2026-11-20"),
  );
  assert.equal(
    receiptsEvent.some((r) => r.expected === "2026-11-25"),
    false,
  );
  const afterEventProj = await readProjection(db, wEvent.u, {
    today: "2026-11-20",
  });
  assert.equal(afterEventProj.nextIncomeDate, "2026-12-25");

  // (c) Crédito escolhido manualmente via confirmIncomeMatch (mesmo sem event_id)
  const wManual = await makeWorld(db, "settled-manual");
  await saveRule(wManual, { effective_month: "2026-10" });
  await addCredit(wManual, {
    date: "2026-11-20",
    cents: 400000,
    description: "EMPREGADOR TESTE 13O",
  });
  const mainSalary = await addCredit(wManual, {
    date: "2026-11-25",
    cents: 800000,
    description: "EMPREGADOR TESTE SALARIO",
  });
  await analyze(wManual);
  const occId = (await readRoutine(db, wManual.u, "2026-11"))
    .income_receipts[0].occurrence_id;
  await confirmIncomeMatch(db, wManual.u, {
    occurrence_id: occId,
    bank_transaction_id: mainSalary,
  });

  const receiptsManual = await asUser(db, wManual.u.userId, (tx) =>
    readReceipts(tx, wManual.u.familyId, "2026-11-20"),
  );
  assert.equal(
    receiptsManual.some((r) => r.expected === "2026-11-25"),
    false,
  );
  const afterManualProj = await readProjection(db, wManual.u, {
    today: "2026-11-20",
  });
  assert.equal(afterManualProj.nextIncomeDate, "2026-12-25");
});

test("5. A1: contas BRL não-cartão/não-investimento entram no caixa por padrão sem quebrar com carteira sem saldo", async () => {
  const w = await makeWorld(db, "cash-all-brl");
  await db.query(
    "UPDATE accounts SET balance_confirmed_cents=100000, balance_confirmed_at='2026-11-20' WHERE id=$1",
    [w.account],
  );
  const benefitWithBalance = randomUUID();
  const benefitEmpty = randomUUID();
  const cardAcc = randomUUID();
  const investAcc = randomUUID();
  for (const [id, name, kind, bal] of [
    [benefitWithBalance, "Carteira BRL", "benefit", 25000],
    [benefitEmpty, "Vale sem saldo", "benefit", null],
    [cardAcc, "Cartão", "card", 90000],
    [investAcc, "Investimento", "investment", 800000],
  ] as const) {
    await db.query(
      `INSERT INTO accounts(id,household_id,name,institution,currency,kind,balance_confirmed_cents,balance_confirmed_at,created_by)
       VALUES($1,$2,$3,'Instituição','BRL',$4,$5,$6,$7)`,
      [
        id,
        w.u.familyId,
        name,
        kind,
        bal,
        bal === null ? null : "2026-11-20",
        w.u.userId,
      ],
    );
  }
  await saveRule(w, { effective_month: "2026-10" });

  const proj = await readProjection(db, w.u, { today: "2026-11-20" });
  assert.equal(proj.sConf, 125000n);
  assert.deepEqual(
    proj.accounts.map((a) => a.id).sort(),
    [w.account, benefitWithBalance].sort(),
  );
  assert.equal(
    proj.gaps.some((g) => g.key === `saldo:${benefitEmpty}`),
    false,
  );
  assert.notEqual(proj.state, "INDETERMINADO");
});

test("6. A2: entradas manuais em aberto entram na projeção mantendo horizonte ancorado no salário", async () => {
  const w = await makeWorld(db, "manual-incomes-proj");
  await db.query(
    "UPDATE accounts SET balance_confirmed_cents=100000, balance_confirmed_at='2026-11-20' WHERE id=$1",
    [w.account],
  );
  await saveRule(w, { effective_month: "2026-10" });

  const extra = await saveItem(db, w.u, {
    month: "2026-11",
    label: "13º salário",
    purpose: "income",
    currency: "BRL",
    amount: "3000,00",
    due_date: "2026-11-22",
  });
  const doneExtra = await saveItem(db, w.u, {
    month: "2026-11",
    label: "Freela já pago",
    purpose: "income",
    currency: "BRL",
    amount: "500,00",
    due_date: "2026-11-21",
  });
  const doneRow = (await readRoutine(db, w.u, "2026-11")).items.find(
    (i) => i.id === doneExtra.id,
  )!;
  await checkItem(db, w.u, {
    id: doneRow.id,
    version: doneRow.version,
    status: "done",
    amount: "500,00",
    date: "2026-11-20",
  });

  const manual = await asUser(db, w.u.userId, (tx) =>
    readManualIncomeReceipts(tx, w.u.familyId, ["2026-11", "2026-12"], "2026-11-20"),
  );
  assert.deepEqual(
    manual.map((m) => m.id),
    [`item:${extra.id}`],
  );

  const proj = await readProjection(db, w.u, { today: "2026-11-20" });
  // Horizonte continua ancorado no salário recorrente (25/11 -> véspera 24/11),
  // e o fluxo da entrada extra (22/11) entra na série e soma +R$ 3.000,00.
  assert.equal(proj.nextIncomeDate, "2026-11-25");
  assert.equal(proj.horizonEnd, "2026-11-24");
  const extraFlow = proj.flows.find((f) => f.key === `inc:item:${extra.id}`);
  assert.ok(extraFlow);
  assert.equal(extraFlow.direction, "in");
  assert.equal(extraFlow.cons.cents, 300000n);
  assert.equal(proj.names.labelByKey.get(extraFlow.key), "13º salário");
  assert.equal(proj.flows.some((f) => f.key === `inc:item:${doneExtra.id}`), false);
  assert.equal(proj.series.at(-1)?.cons, 400000n);
});

test("7. A3: readRoutine no mês financiado (12/2026) também expõe candidatos do mês do pagamento (11/2026)", async () => {
  const w = await makeWorld(db, "funded-month-review");
  await saveRule(w, { effective_month: "2026-10" });
  const c1 = await addCredit(w, {
    date: "2026-11-20",
    cents: 400000,
    description: "EMPREGADOR TESTE 13O",
  });
  const c2 = await addCredit(w, {
    date: "2026-11-25",
    cents: 800000,
    description: "EMPREGADOR TESTE SALARIO",
  });
  await analyze(w);

  const dec = await readRoutine(db, w.u, "2026-12");
  const decSalary = await incomeItem(w, "2026-12");
  const receipt = dec.income_receipts.find(
    (r) => r.monthly_item_id === decSalary.id,
  );
  assert.ok(receipt);
  assert.equal(receipt.occurrence_month, "2026-11");
  assert.equal(receipt.state, "review");
  assert.deepEqual(
    receipt.candidates.map((c) => c.id),
    [c2, c1],
  );
});

test("8. aba Mês não desconta staleness em dezembro e heroProps usa snapshotDate real na ressalva", async () => {
  const w = await makeWorld(db, "future-no-stale");
  await db.query(
    "UPDATE accounts SET balance_confirmed_cents=500000, balance_confirmed_at='2026-11-25' WHERE id=$1",
    [w.account],
  );
  await saveRule(w, { effective_month: "2026-10" });
  const cat = (
    await db.query<{ id: string }>(
      "SELECT id FROM categories WHERE household_id=$1 LIMIT 1",
      [w.u.familyId],
    )
  ).rows[0].id;
  await createManualEvent(db, w.u, {
    account_id: w.account,
    date: "2026-11-16",
    description: "GASTO SEMANAL",
    amount: "-700,00",
    kind: "expense",
    category_id: cat,
    counter_account_id: null,
    counter_currency: null,
    counter_amount: null,
    related_event_id: null,
  });

  const dec = await readProjectionMonth(db, w.u, "2026-12", {
    today: "2026-11-28",
  });
  assert.equal(dec.mode, "future");
  if (dec.mode !== "future") return;
  assert.equal(dec.sConf, "500000");
  assert.equal(dec.snapshotDate, "2026-11-25");
  assert.equal(dec.startCents, "500000");
  assert.equal(dec.low.cons.cents, "500000");
  assert.equal(
    dec.gaps.some((g) => g.key.startsWith("stale:")),
    false,
  );

  const view = wireToView(dec, "2026-12")!;
  assert.equal(view.start.date, "2026-12-01");
  assert.equal(view.start.snapshotDate, "2026-11-25");
  assert.equal(view.start.currentBalanceCents, "500000");

  const hero = heroProps({
    pv: {
      ...view,
      gaps: [{ key: "stale:saldo", reason: "", impactCents: "3000" }],
    },
    isFuture: true,
    month: "2026-12",
    analysis: analyzeMonth([], "2026-12", {
      today: "2026-11-28",
      status: "future",
    }),
    currency: "BRL",
  });
  assert.match(hero.reason?.sentence ?? "", /25\/11/);
  assert.doesNotMatch(hero.reason?.sentence ?? "", /01\/12/);
});

test("9. despesa sem data de dezembro cai em 01/12 sem vazar para novembro nem reduzir startCents", async () => {
  const w = await makeWorld(db, "future-undated-item");
  await db.query(
    "UPDATE accounts SET balance_confirmed_cents=500000, balance_confirmed_at='2026-11-28' WHERE id=$1",
    [w.account],
  );
  await saveRule(w, { effective_month: "2026-10" });
  await saveItem(db, w.u, {
    month: "2026-12",
    label: "Mercado dezembro",
    purpose: "expense",
    currency: "BRL",
    amount: "1500,00",
    due_date: null,
  });

  const nov = await readProjectionMonth(db, w.u, "2026-11", {
    today: "2026-11-28",
  });
  assert.equal(nov.mode, "current");
  const novView = wireToView(nov, "2026-11")!;
  assert.equal(
    novView.upcoming.some((u) => u.label === "Mercado dezembro"),
    false,
  );
  assert.equal(novView.flow.estimatedCents, "0");

  const dec = await readProjectionMonth(db, w.u, "2026-12", {
    today: "2026-11-28",
  });
  assert.equal(dec.mode, "future");
  if (dec.mode !== "future") return;
  assert.equal(dec.startCents, "500000");
  assert.equal(
    dec.flows.some(
      (f) => f.label === "Mercado dezembro" && f.cons.date === "2026-12-01",
    ),
    true,
  );
  assert.equal(dec.low.cons.cents, "350000");
});

test("10. attachSettledBillPayments e readProjection abatem faturas já debitadas na conta corrente", async () => {
  const cardBlack = randomUUID();
  const cardUni = randomUUID();
  const cardOpen = randomUUID();
  const cardNames = new Map<string, string>([
    [cardBlack, "PERSONNALITE MULT BLACK"],
    [cardUni, "Itau Uniclass Visa Signature"],
    [cardOpen, "Nubank Platinum"],
  ]);

  const matched = attachSettledBillPayments({
    today: "2026-11-28",
    cardNames,
    bills: [
      {
        card: cardBlack,
        dueMonth: "2026-11",
        due: "2026-11-26",
        bankTotal: 1183683n,
        bankClosed: true,
        needsReview: false,
        manual: null,
        estimate: 0n,
        payments: [],
      },
      {
        card: cardUni,
        dueMonth: "2026-11",
        due: "2026-11-17",
        bankTotal: 8570n,
        bankClosed: true,
        needsReview: false,
        manual: null,
        estimate: 0n,
        payments: [],
      },
      {
        card: cardOpen,
        dueMonth: "2026-12",
        due: "2026-12-17",
        bankTotal: null,
        bankClosed: false,
        needsReview: false,
        manual: null,
        estimate: 72468n,
        payments: [],
      },
    ],
    payments: [
      {
        id: "ev:black",
        date: "2026-11-26",
        cents: 1173693n,
        description: "Débito automático Fatura Person Mult Black",
        counterAccountId: null,
      },
      {
        id: "ev:uni",
        date: "2026-11-17",
        cents: 8570n,
        description: "Débito automático Fatura Itau Uniclass Vs Sig",
        counterAccountId: null,
      },
    ],
  });

  assert.equal(reconcileBill(matched[0], "2026-11-28").length, 0);
  assert.equal(reconcileBill(matched[1], "2026-11-28").length, 0);
  assert.equal(reconcileBill(matched[2], "2026-11-28")[0]?.cons.cents, 72468n);

  // Integração no banco: bank_card_bills sem payments + débito automático em bank_transactions.
  const w = await makeWorld(db, "paid-bill-db");
  await db.query(
    "UPDATE accounts SET balance_confirmed_cents=1682659, balance_confirmed_at='2026-11-28' WHERE id=$1",
    [w.account],
  );
  await saveRule(w, { effective_month: "2026-10", day: 25, budget_offset: 1 });
  const cardAcc = randomUUID();
  const conn = randomUUID();
  const bankCard = randomUUID();
  await db.query(
    `INSERT INTO accounts(id,household_id,name,institution,currency,kind,created_by)
     VALUES($1,$2,'PERSONNALITE MULT BLACK','Itaú','BRL','card',$3)`,
    [cardAcc, w.u.familyId, w.u.userId],
  );
  await db.query(
    `INSERT INTO bank_connections(id,household_id,user_id,item_id,label,owner_label,start_date)
     VALUES($1,$2,$3,$4,'Cartão','Titular','2026-01-01')`,
    [conn, w.u.familyId, w.u.userId, randomUUID()],
  );
  await db.query(
    `INSERT INTO bank_accounts(id,household_id,connection_id,remote_id,label,currency,account_type,local_account_id)
     VALUES($1,$2,$3,$4,'Black','BRL','CREDIT',$5)`,
    [bankCard, w.u.familyId, conn, randomUUID(), cardAcc],
  );
  await db.query(
    `INSERT INTO bank_card_bills(id,household_id,bank_account_id,remote_id,due_date,close_date,total_cents,currency,charges_cents,payments,raw_total,needs_review)
     VALUES($1,$2,$3,$4,'2026-11-26','2026-11-19',1183683,'BRL',1183683,'[]',11836.83,false)`,
    [randomUUID(), w.u.familyId, bankCard, randomUUID()],
  );
  await db.query(
    `INSERT INTO bank_transactions(id,household_id,bank_account_id,local_account_id,remote_id,transaction_date,description,amount_cents,currency,provider_status,operation_type,payload_hash,last_seen_run)
     VALUES($1,$2,$3,$4,$5,'2026-11-26','Débito automático Fatura Person Mult Black',-1173693,'BRL','POSTED','DEBITO','synthetic',$6)`,
    [randomUUID(), w.u.familyId, w.bankAccount, w.account, randomUUID(), randomUUID()],
  );

  const proj = await readProjection(db, w.u, { today: "2026-11-28" });
  assert.equal(
    proj.flows.some((f) => f.key === `bill:${cardAcc}:2026-11`),
    false,
  );
  assert.equal(proj.series[0]?.cons, 1682659n);
});

test("11. reconcile absorve agendamento com mesmo valor e data de item planejado", () => {
  const flows = reconcile({
    today: "2026-11-28",
    snapshotDate: "2026-11-28",
    items: [
      {
        id: "esp",
        purpose: "expense",
        planned: 45000n,
        paid: null,
        status: "open",
        due: "2026-12-01",
        paidDate: null,
        derived: false,
        eventCovered: null,
        bankCovered: false,
      },
      {
        id: "praia",
        purpose: "expense",
        planned: 20000n,
        paid: null,
        status: "open",
        due: "2026-12-03",
        paidDate: null,
        derived: false,
        eventCovered: null,
        bankCovered: false,
      },
    ],
    bills: [],
    scheduled: [
      { id: "pix-esp", cents: 45000n, date: "2026-12-01", coverage: "not_covered" },
      { id: "pix-praia", cents: 40000n, date: "2026-12-03", coverage: "not_covered" },
    ],
    receipts: [],
  });
  const keys = flows.map((f) => f.key);
  assert.equal(keys.includes("item:esp"), true);
  assert.equal(keys.includes("sched:pix-esp"), false);
  assert.equal(keys.includes("item:praia"), true);
  assert.equal(keys.includes("sched:pix-praia"), true);
});

test("12. cashCard mostra o nome da próxima entrada no contador do topo", async () => {
  const w = await makeWorld(db, "next-income-label");
  await db.query(
    "UPDATE accounts SET balance_confirmed_cents=1000000, balance_confirmed_at='2026-11-28' WHERE id=$1",
    [w.account],
  );
  await saveRule(w, { effective_month: "2026-10", day: 25, budget_offset: 1 });
  await saveRule(w, {
    label: "13º salário (2ª parcela)",
    match_text: "13 SALARIO",
    day: 18,
    expected_cents: "330000",
    effective_month: "2026-12",
    budget_offset: 0,
  });

  const wire = await readProjectionMonth(db, w.u, "2026-11", {
    today: "2026-11-28",
  });
  assert.equal(wire.mode, "current");
  if (wire.mode !== "current") return;
  assert.equal(wire.nextIncomeDate, "2026-12-18");
  assert.equal(wire.nextIncomeLabel, "13º salário (2ª parcela)");

  const view = wireToView(wire, "2026-11")!;
  const card = cashCard(view, "BRL", false)!;
  assert.equal(card.eyebrow, "Até 17/12");
  assert.equal(card.caption, "Faltam 20 dias para 13º salário (2ª parcela)");
});



