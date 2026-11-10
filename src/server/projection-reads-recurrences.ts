import type { Transaction } from "@electric-sql/pglite";
import { economicEffect, type Kind } from "../domain/finance.ts";
import { shiftMonth } from "../domain/card-cycle.ts";
import {
  detectRecurrences,
  type RecurrenceProjection,
  type Spend,
} from "../domain/projection-recurrences.ts";
import { laterDay, outFlow } from "../domain/projection-reconcile-shared.ts";
import type { ReconciledFlow } from "../domain/projection-reconcile.ts";
import { merchantKey } from "./assisted.ts";
import { competenceOf, type CardCompetenceContext } from "./card-competence.ts";

// F1c do Copiloto (leituras de recorrência): lê o histórico de gastos aprovados
// e as decisões do usuário, roda detectRecurrences (motor puro) e converte as
// previsões em fluxos de saída. Só leitura, por família (RLS + household_id).

type FlowLabels = {
  labelByKey: Map<string, string>;
  categoryByKey: Map<string, string>;
};

const pairKey = (scope: string, merchant: string) => `${scope}\u0000${merchant}`;

// Decisões do usuário (confirmar/dispensar), na chave do motor scope|merchant.
export async function readRecurrenceDecisions(
  tx: Transaction,
  familyId: string,
): Promise<Map<string, "confirm" | "dismiss">> {
  const rows = (
    await tx.query<{
      scope: string;
      merchant_key: string;
      decision: "confirm" | "dismiss";
    }>(
      "SELECT scope,merchant_key,decision FROM recurrence_decisions WHERE household_id=$1",
      [familyId],
    )
  ).rows;
  return new Map(rows.map((r) => [pairKey(r.scope, r.merchant_key), r.decision]));
}

// Gasto real aprovado (BRL) dos 3 meses completos anteriores + o mês atual (o
// motor usa o mês atual só para não reprojetar o que já aconteceu). Só conta o
// que economicEffect trata como despesa: transferência, pagamento de fatura,
// estorno e entrada ficam de fora. merchant = merchantKey (a normalização do
// app); scope = id do cartão ou 'cash'.
export async function readSpendHistory(
  tx: Transaction,
  familyId: string,
  currentMonth: string,
): Promise<{
  spends: Spend[];
  categoryByPair: Map<string, string | null>;
}> {
  const from = shiftMonth(currentMonth, -3) + "-01";
  const to = shiftMonth(currentMonth, 1) + "-01";
  const rows = (
    await tx.query<{
      kind: Kind;
      amount_cents: string;
      description: string;
      transaction_date: string;
      account_id: string;
      is_card: boolean;
      category_id: string | null;
      recurring: boolean | null;
    }>(
      `SELECT e.kind,e.amount_cents::text,e.description,e.transaction_date::text,
        e.account_id,(a.kind='card') AS is_card,e.category_id,(c.essential OR c.fixed) AS recurring
       FROM economic_events e
       JOIN accounts a ON a.household_id=e.household_id AND a.id=e.account_id
       LEFT JOIN categories c ON c.household_id=e.household_id AND c.id=e.category_id
       WHERE e.household_id=$1 AND e.currency='BRL'
         AND e.kind IN ('expense','card_purchase','fee')
         AND e.counter_account_id IS NULL
         AND e.transaction_date>=$2::date AND e.transaction_date<$3::date
       ORDER BY e.transaction_date,e.id`,
      [familyId, from, to],
    )
  ).rows;
  const spends: Spend[] = [];
  const categoryByPair = new Map<string, string | null>();
  for (const r of rows) {
    const cents = economicEffect(r.kind, BigInt(r.amount_cents)).expense;
    const merchant = merchantKey(r.description);
    if (cents <= 0n || !merchant) continue;
    const scope = r.is_card ? r.account_id : "cash";
    spends.push({
      scope,
      merchant,
      month: r.transaction_date.slice(0, 7),
      day: Number(r.transaction_date.slice(8, 10)),
      cents,
      recurringCategory: r.recurring === true,
    });
    const pk = pairKey(scope, merchant);
    if (r.category_id || !categoryByPair.has(pk))
      categoryByPair.set(pk, r.category_id ?? categoryByPair.get(pk) ?? null);
  }
  return { spends, categoryByPair };
}

// Anti-duplicidade: mês+categoria já cobertos por item NÃO derivado do plano.
async function readPlannedCategoryMonths(
  tx: Transaction,
  familyId: string,
  months: string[],
): Promise<Set<string>> {
  const rows = (
    await tx.query<{ category_id: string; month: string }>(
      `SELECT category_id::text,to_char(month,'YYYY-MM') AS month FROM monthly_items
       WHERE household_id=$1 AND NOT archived AND NOT derived AND currency='BRL'
         AND purpose IN ('expense','card','saving') AND category_id IS NOT NULL
         AND to_char(month,'YYYY-MM')=ANY($2)`,
      [familyId, months],
    )
  ).rows;
  return new Set(rows.map((r) => `${r.category_id}:${r.month}`));
}

// Anti-duplicidade: lançamentos do banco ainda não aprovados (agendados ou
// pendentes) por mês+lojista, com o valor absoluto em centavos. A previsão só
// sai se houver pendente do par com valor parecido (ver isSimilarAmount).
async function readPendingMerchantMonths(
  tx: Transaction,
  familyId: string,
  months: string[],
): Promise<Map<string, bigint[]>> {
  const rows = (
    await tx.query<{ description: string; month: string; amount: string }>(
      `SELECT description,to_char(transaction_date,'YYYY-MM') AS month,amount_cents::text AS amount FROM bank_transactions
       WHERE household_id=$1 AND status<>'ignored' AND event_id IS NULL
         AND NOT changed AND NOT missing AND amount_cents<0
         AND to_char(transaction_date,'YYYY-MM')=ANY($2)`,
      [familyId, months],
    )
  ).rows;
  const byPair = new Map<string, bigint[]>();
  for (const r of rows) {
    const key = `${merchantKey(r.description)}:${r.month}`;
    const list = byPair.get(key) ?? [];
    list.push(-BigInt(r.amount));
    byPair.set(key, list);
  }
  return byPair;
}

// Valor parecido: dentro de ±20% da referência (centavos, BigInt, sem float).
function isSimilarAmount(amount: bigint, ref: bigint): boolean {
  const diff = amount > ref ? amount - ref : ref - amount;
  return diff * 100n <= ref * 20n;
}

function lastDayOf(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// "NETFLIX COM" -> "Netflix Com": rótulo legível do lojista normalizado.
function readable(merchant: string): string {
  return merchant
    .toLowerCase()
    .replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

// Cartão: o caixa sai no vencimento da fatura que contém a compra no dia
// previsto (competência do núcleo); sem ciclo conhecido, vale o dia da compra.
function cashDate(
  r: RecurrenceProjection,
  competence: CardCompetenceContext,
  today: string,
): string {
  const day = String(Math.min(r.day, lastDayOf(r.month))).padStart(2, "0");
  const purchase = `${r.month}-${day}`;
  const due =
    r.scope === "cash"
      ? null
      : competenceOf(competence, {
          account_id: r.scope,
          transaction_date: purchase,
        }).dueDate;
  return laterDay(due ?? purchase, today);
}

// Fluxos de recorrência do horizonte (mês atual e seguinte) + rótulos/categorias
// para o fio. Em dúvida, descarta: mostrar a menos é melhor que contar 2x.
export async function readRecurrenceFlows(
  tx: Transaction,
  familyId: string,
  competence: CardCompetenceContext,
  today: string,
  months: string[],
): Promise<{ flows: ReconciledFlow[]; names: FlowLabels }> {
  const currentMonth = today.slice(0, 7);
  const [decisions, history, planned, pending, cats] = await Promise.all([
    readRecurrenceDecisions(tx, familyId),
    readSpendHistory(tx, familyId, currentMonth),
    readPlannedCategoryMonths(tx, familyId, months),
    readPendingMerchantMonths(tx, familyId, months),
    tx.query<{ id: string; name: string }>(
      "SELECT id::text,name FROM categories WHERE household_id=$1",
      [familyId],
    ),
  ]);
  const catName = new Map(cats.rows.map((c) => [c.id, c.name]));
  const labelByKey = new Map<string, string>();
  const categoryByKey = new Map<string, string>();
  const flows: ReconciledFlow[] = [];
  const projections = detectRecurrences(history.spends, {
    currentMonth,
    horizonMonths: months,
    decisions,
  });
  for (const r of projections) {
    const categoryId = history.categoryByPair.get(pairKey(r.scope, r.merchant));
    if (categoryId && planned.has(`${categoryId}:${r.month}`)) continue;
    const amounts = pending.get(`${r.merchant}:${r.month}`);
    if (
      amounts?.some(
        (a) => isSimilarAmount(a, r.nom) || isSimilarAmount(a, r.cons),
      )
    )
      continue;
    const date = cashDate(r, competence, today);
    flows.push(
      outFlow(
        r.key,
        date,
        r.nom,
        date,
        r.cons,
        r.quality,
        [r.key],
        "Gasto recorrente previsto pelo histórico.",
      ),
    );
    labelByKey.set(r.key, readable(r.merchant));
    const name = categoryId ? catName.get(categoryId) : undefined;
    if (name) categoryByKey.set(r.key, name);
  }
  return { flows, names: { labelByKey, categoryByKey } };
}
