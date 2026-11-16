import type { Transaction } from "@electric-sql/pglite";
import { asUser, type Database } from "./db.ts";
import type { Identity } from "./auth.ts";
import { economicEffect, type Kind } from "../domain/finance.ts";
import { addDays } from "../domain/day.ts";
import { shiftMonth } from "../domain/card-cycle.ts";
import {
  balanceSeries,
  categoryByMonth,
  categoryPeriods,
  dailySpend,
  fixedSplit,
  monthSummary,
  places,
  type MonthFlow,
} from "../domain/insights.ts";
import { readAutoCountedChecking, readRealizedSpend, type RealizedSpend } from "./realized-spend.ts";
import { readToday } from "./projection.ts";
import { fixedEventIds } from "./fixed-events.ts";
import { readable } from "./projection-reads-recurrences.ts";
import type { Wire } from "./copilot.ts";

// Panorama: o que a casa ganha, guarda e gasta, e para onde vai. Só leitura,
// por família (RLS + household_id). Tudo em BRL. Entradas e saídas vêm dos
// lançamentos aprovados; os gastos detalhados somam também o que o banco já
// trouxe e ainda espera aprovação (mesma fonte do Copiloto). A saída mensal é a
// soma desse mesmo consumo líquido, então fecha com categorias e dias; a
// entrada soma eventos e as entradas pendentes que o Mês também conta.

async function readMonthFlows(
  tx: Transaction,
  p: { familyId: string; from: string; to: string },
  spend: readonly RealizedSpend[],
): Promise<MonthFlow[]> {
  const [events, checking] = await Promise.all([
    tx.query<{ kind: Kind; amount_cents: string; month: string }>(
      `SELECT kind,amount_cents::text,to_char(transaction_date,'YYYY-MM') AS month
       FROM economic_events
       WHERE household_id=$1 AND currency='BRL'
         AND transaction_date>=$2::date AND transaction_date<$3::date`,
      [p.familyId, p.from, p.to],
    ),
    readAutoCountedChecking(tx, p),
  ]);
  const byMonth = new Map<string, MonthFlow>();
  // `to` é exclusivo (amanhã): o último mês é o do dia anterior a ele.
  const lastMonth = addDays(p.to, -1).slice(0, 7);
  for (let m = p.from.slice(0, 7); m <= lastMonth; m = shiftMonth(m, 1))
    byMonth.set(m, { month: m, in: 0n, out: 0n });
  for (const r of events.rows) {
    const flow = byMonth.get(r.month);
    if (flow) flow.in += economicEffect(r.kind, BigInt(r.amount_cents)).income;
  }
  for (const r of checking) {
    const flow = byMonth.get(r.transaction_date.slice(0, 7));
    if (flow && BigInt(r.amount_cents) > 0n) flow.in += BigInt(r.amount_cents);
  }
  for (const r of spend) {
    const flow = byMonth.get(r.date.slice(0, 7));
    if (flow) flow.out += r.cents;
  }
  return [...byMonth.values()];
}

// Saldo das contas correntes no fim de cada dia, pelos lançamentos
// registrados, desde o saldo inicial de cada conta (antes dele não há linha).
async function readBalance(
  tx: Transaction,
  p: { familyId: string; from: string; to: string },
) {
  const accounts = (
    await tx.query<{ id: string; opening_cents: string; opening_date: string }>(
      `SELECT id,opening_cents::text,opening_date::text FROM accounts
       WHERE household_id=$1 AND kind='checking' AND currency='BRL'
         AND opening_cents IS NOT NULL`,
      [p.familyId],
    )
  ).rows;
  if (!accounts.length) return [];
  const moves = (
    await tx.query<{ account_id: string; day: string; cents: string }>(
      `SELECT l.account_id,l.transaction_date::text AS day,sum(l.amount_cents)::text AS cents
       FROM ledger_entries l JOIN accounts a ON a.household_id=l.household_id AND a.id=l.account_id
       WHERE l.household_id=$1 AND a.kind='checking' AND a.currency='BRL'
         AND l.transaction_date>a.opening_date AND l.transaction_date<=$2::date
       GROUP BY l.account_id,l.transaction_date`,
      [p.familyId, p.to],
    )
  ).rows;
  const earliest = accounts.map((a) => a.opening_date).sort()[0];
  return balanceSeries({
    from: earliest > p.from ? earliest : p.from,
    to: p.to,
    accounts: accounts.map((a) => ({
      id: a.id,
      openingCents: BigInt(a.opening_cents),
      openingDate: a.opening_date,
    })),
    moves: moves.map((m) => ({ account: m.account_id, date: m.day, cents: BigInt(m.cents) })),
  });
}

export async function readInsights(
  db: Database,
  user: Identity,
  opts: { today?: string } = {},
) {
  return asUser(db, user.userId, async (tx) => {
    const today = opts.today ?? (await readToday(tx));
    const month = today.slice(0, 7);
    const yearFrom = shiftMonth(month, -11) + "-01";
    const tomorrow = addDays(today, 1);
    const scope = { familyId: user.familyId, from: yearFrom, to: tomorrow };
    const [spend, balance] = await Promise.all([
      readRealizedSpend(tx, scope),
      readBalance(tx, { familyId: user.familyId, from: addDays(today, -365), to: today }),
    ]);
    const months = await readMonthFlows(tx, scope, spend);
    const fixedEvents = await fixedEventIds(
      tx,
      user.familyId,
      spend.flatMap((s) => (s.eventId ? [s.eventId] : [])),
    );
    const toPlaces = (from: string) =>
      places(spend, from).map((pl) => ({ ...pl, label: readable(pl.merchant) }));
    return {
      today,
      months,
      summary: monthSummary(months, month),
      balance,
      categories: categoryPeriods(spend, today),
      categoryMonths: categoryByMonth(
        spend,
        months.map((m) => m.month),
      ),
      fixed: fixedSplit(spend, { month, fixedEvents }),
      days: dailySpend(spend, today),
      places: {
        quarter: toPlaces(shiftMonth(month, -2) + "-01"),
        year: toPlaces(yearFrom),
      },
    };
  });
}

export type Insights = Awaited<ReturnType<typeof readInsights>>;
export type InsightsWire = Wire<Insights>;
