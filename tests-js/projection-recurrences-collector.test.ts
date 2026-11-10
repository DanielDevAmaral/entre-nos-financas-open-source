import { before, after, test } from "node:test";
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
import {
  readProjection,
  toProjectionWire,
  type ProjectionReport,
} from "../src/server/projection.ts";

// F0c ligada ao coletor: recorrências detectadas no histórico viram fluxos
// rec: em readProjection. Banco PGlite em memória; "hoje" fixo em 2026-11-09.
// Janela de detecção: ago, set e out de 2026. Horizonte: 2026-11 e 2026-12.
const TODAY = "2026-11-09";

let db: PGlite;
let u: Identity;
let bank: string;
let card: string;
const cat: Record<string, string> = {};
let report: ProjectionReport;

async function run(sql: string, params: unknown[] = []) {
  return asUser(db, u.userId, (tx) => tx.query(sql, params));
}

async function account(name: string, kind: string) {
  const id = randomUUID();
  await run(
    "INSERT INTO accounts(id,household_id,name,institution,currency,kind,opening_cents,opening_date,created_by) VALUES($1,$2,$3,'Inst','BRL',$4,0,'2025-12-31',$5)",
    [id, u.familyId, name, kind, u.userId],
  );
  return id;
}

async function category(name: string, essential: boolean, fixed = false) {
  // createFamily já semeia categorias padrão: grava as flags sobre a existente.
  const id = (
    await run(
      `INSERT INTO categories(id,household_id,name,essential,fixed) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT(household_id,name) DO UPDATE SET essential=$4,fixed=$5 RETURNING id`,
      [randomUUID(), u.familyId, name, essential, fixed],
    )
  ).rows[0] as { id: string };
  cat[name] = id.id;
}

// Gasto aprovado: valor positivo em centavos, gravado com o sinal do tipo.
async function spend(
  account_id: string,
  kind: "expense" | "card_purchase",
  description: string,
  date: string,
  cents: number,
  categoryName: string,
) {
  const id = randomUUID();
  // Evento + par de lançamentos na MESMA transação (trigger de balanceamento).
  await asUser(db, u.userId, async (tx) => {
    await tx.query(
      `INSERT INTO economic_events(id,household_id,account_id,kind,transaction_date,description,original_description,amount_cents,currency,category_id,created_by)
       VALUES($1,$2,$3,$4,$5,$6,$6,$7,'BRL',$8,$9)`,
      [
        id,
        u.familyId,
        account_id,
        kind,
        date,
        description,
        -cents,
        cat[categoryName],
        u.userId,
      ],
    );
    await tx.query(
      `INSERT INTO ledger_entries(id,household_id,event_id,account_id,nominal,currency,amount_cents,transaction_date)
       VALUES($1,$2,$3,$4,NULL,'BRL',$5,$8),($6,$2,$3,NULL,'expense','BRL',$7,$8)`,
      [randomUUID(), u.familyId, id, account_id, -cents, randomUUID(), cents, date],
    );
  });
}

// O mesmo gasto nos meses ago/set/out (ou só nos meses pedidos).
async function monthly(
  accountId: string,
  kind: "expense" | "card_purchase",
  description: string,
  day: string,
  cents: number,
  categoryName: string,
  months = ["2026-08", "2026-09", "2026-10"],
) {
  for (const m of months)
    await spend(accountId, kind, description, `${m}-${day}`, cents, categoryName);
}

const flow = (key: string) => report.flows.find((f) => f.key === key);

before(async () => {
  db = await openDatabase();
  await createFamily(db, {
    email: "rec-coletor@example.invalid",
    name: "Família recorrência",
    password: "SenhaFicticia!2026",
    familyName: "Família recorrência",
  });
  const row = (
    await db.query<{ id: string }>(
      "SELECT id FROM users WHERE email='rec-coletor@example.invalid'",
    )
  ).rows[0];
  u = (await identity(db, await issueSession(db, row.id)))!;

  bank = await account("Banco rec", "checking");
  await run(
    "UPDATE accounts SET balance_confirmed_cents=900000,balance_confirmed_at=$2 WHERE id=$1",
    [bank, TODAY],
  );
  card = await account("Cartão rec", "card");
  await run(
    `INSERT INTO card_cycle_versions(id,household_id,account_id,closing_day,due_day,due_month_offset,valid_from,first_due_month,created_by)
     VALUES($1,$2,$3,25,5,1,'2026-01-01','2026-01-01',$4)`,
    [randomUUID(), u.familyId, card, u.userId],
  );

  await category("Assinaturas", true);
  await category("Moradia fixa", false, true);
  await category("Saude", true);
  await category("Lazer", false);

  // (i) 2 de 3 meses, essencial.
  await monthly(bank, "expense", "AGUA SABESP", "12", 8000, "Moradia fixa", [
    "2026-09",
    "2026-10",
  ]);
  // (ii) categoria não recorrente nunca vira.
  await monthly(bank, "expense", "RESTAURANTE XYZ", "15", 9000, "Lazer");
  // (iii) dismiss e confirm.
  await monthly(bank, "expense", "SPOTIFY", "10", 2000, "Assinaturas");
  await monthly(bank, "expense", "HBO MAX", "11", 3000, "Assinaturas");
  for (const [m, d] of [
    ["SPOTIFY", "dismiss"],
    ["HBO MAX", "confirm"],
  ])
    await run(
      "INSERT INTO recurrence_decisions(household_id,scope,merchant_key,decision,decided_by) VALUES($1,'cash',$2,$3,$4)",
      [u.familyId, m, d, u.userId],
    );
  // (iv) item do plano na mesma categoria suprime só o mês do item.
  await monthly(bank, "expense", "ACADEMIA SMART", "20", 15000, "Saude");
  await run(
    `INSERT INTO monthly_items(id,household_id,month,label,purpose,currency,planned_cents,category_id,status,created_by)
     VALUES($1,$2,'2026-11-01','Plano de saúde','expense','BRL',50000,$3,'open',$4)`,
    [randomUUID(), u.familyId, cat["Saude"], u.userId],
  );
  // (v) cartão: compra dia 10 cai no vencimento da fatura (05 do mês seguinte).
  await monthly(card, "card_purchase", "SEGURO CELULAR", "10", 4000, "Assinaturas");
  // (vi) já ocorrido no mês atual não reprojeta nov; dez continua.
  await monthly(bank, "expense", "GAS ENCANADO", "05", 6000, "Moradia fixa", [
    "2026-08",
    "2026-09",
    "2026-10",
    "2026-11",
  ]);

  // (vii) saída pendente do banco no mesmo lojista+mês: só suprime se o valor
  // for parecido (±20%) com a previsão.
  const connection = randomUUID();
  const bankAccount = randomUUID();
  await run(
    "INSERT INTO bank_credentials(household_id,user_id,sealed) VALUES($1,$2,'synthetic')",
    [u.familyId, u.userId],
  );
  await run(
    `INSERT INTO bank_connections(id,household_id,user_id,item_id,label,owner_label,start_date) VALUES($1,$2,$3,$4,'Teste','Teste','2026-01-01')`,
    [connection, u.familyId, u.userId, randomUUID()],
  );
  await run(
    `INSERT INTO bank_accounts(id,household_id,connection_id,remote_id,label,currency,account_type,local_account_id) VALUES($1,$2,$3,$4,'Conta','BRL','BANK',$5)`,
    [bankAccount, u.familyId, connection, randomUUID(), bank],
  );
  for (const [merchant, pendingCents] of [
    ["PILATES IGUAL", 9900],
    ["PILATES PROXIMO", 10500],
    ["PILATES DIFERENTE", 3000],
  ] as const) {
    // Assinaturas: sem item de plano em nov, para isolar a regra do pendente.
    await monthly(bank, "expense", merchant, "18", 9900, "Assinaturas");
    await run(
      `INSERT INTO bank_transactions(id,household_id,bank_account_id,local_account_id,remote_id,transaction_date,description,amount_cents,currency,provider_status,payload_hash,last_seen_run) VALUES($1,$2,$3,$4,$5,'2026-11-18',$6,$7,'BRL','PENDING','synthetic',$8)`,
      [
        randomUUID(),
        u.familyId,
        bankAccount,
        bank,
        randomUUID(),
        merchant,
        -pendingCents,
        randomUUID(),
      ],
    );
  }

  report = await readProjection(db, u, { today: TODAY });
});

after(async () => {
  await db?.close();
});

test("gasto em 2 de 3 meses de categoria essencial/fixa vira fluxo rec: no mês seguinte", () => {
  const f = flow("rec:cash:AGUA SABESP:2026-11");
  assert.ok(f, "fluxo de novembro");
  assert.equal(f.direction, "out");
  assert.equal(f.quality, "estimated");
  assert.equal(f.nom.cents, 8000n);
  assert.equal(f.nom.date, "2026-11-12");
  assert.ok(flow("rec:cash:AGUA SABESP:2026-12"), "fluxo de dezembro");
  const wire = toProjectionWire(report).flows.find(
    (x) => x.key === "rec:cash:AGUA SABESP:2026-11",
  );
  assert.equal(wire?.label, "Agua Sabesp");
  assert.equal(wire?.category, "Moradia fixa");
});

test("categoria não recorrente não vira fluxo", () => {
  assert.equal(
    report.flows.some((f) => f.key.includes("RESTAURANTE")),
    false,
  );
});

test("dismiss remove e confirm vira structural, sem lacuna", () => {
  assert.equal(
    report.flows.some((f) => f.key.includes("SPOTIFY")),
    false,
  );
  const confirmed = flow("rec:cash:HBO MAX:2026-11");
  assert.equal(confirmed?.quality, "structural");
  assert.equal(
    report.gaps.some((g) => g.key === "rec:cash:HBO MAX:2026-11"),
    false,
  );
  const estimated = report.gaps.some((g) =>
    g.key.startsWith("rec:cash:AGUA SABESP"),
  );
  assert.ok(estimated, "recorrência estimada vira lacuna");
});

test("item do plano na mesma categoria suprime a recorrência naquele mês", () => {
  assert.equal(flow("rec:cash:ACADEMIA SMART:2026-11"), undefined);
  assert.ok(flow("rec:cash:ACADEMIA SMART:2026-12"), "outro mês segue");
});

test("recorrência de cartão cai no vencimento da fatura", () => {
  const nov = flow(`rec:${card}:SEGURO CELULAR:2026-11`);
  assert.equal(nov?.nom.date, "2026-12-05");
  assert.equal(nov?.cons.date, "2026-12-05");
  const dez = flow(`rec:${card}:SEGURO CELULAR:2026-12`);
  assert.equal(dez?.nom.date, "2027-01-05");
});

test("gasto já ocorrido no mês atual não reprojeta", () => {
  assert.equal(flow("rec:cash:GAS ENCANADO:2026-11"), undefined);
  assert.ok(flow("rec:cash:GAS ENCANADO:2026-12"));
});

test("pendente do mesmo lojista com valor parecido suprime a previsão do mês", () => {
  assert.equal(flow("rec:cash:PILATES IGUAL:2026-11"), undefined);
  assert.equal(flow("rec:cash:PILATES PROXIMO:2026-11"), undefined);
  assert.ok(flow("rec:cash:PILATES IGUAL:2026-12"), "outro mês segue");
});

test("pendente do mesmo lojista com valor bem diferente não suprime a previsão", () => {
  const f = flow("rec:cash:PILATES DIFERENTE:2026-11");
  assert.ok(f, "previsão permanece");
  assert.equal(f.nom.cents, 9900n);
});

test("sem pendente do lojista a previsão continua", () => {
  assert.ok(flow("rec:cash:AGUA SABESP:2026-11"));
});
