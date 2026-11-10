import type { Transaction } from "@electric-sql/pglite";
import {
  WEEKS_WINDOW,
  weeklyRate,
  weeklyTotals,
  type Rate,
} from "../domain/everyday.ts";
import { addDays, mondayOf } from "../domain/day.ts";
import { readRealizedSpend } from "./realized-spend.ts";

// Ritmo semanal do gasto do dia a dia por escopo ('cash' ou id do cartão),
// estimado pelas 8 semanas completas antes da semana de hoje. Fica de fora o
// que o plano ou as recorrências previstas já cobrem. Só leitura, por família.

function recurrencePairs(recurrenceKeys: readonly string[]): Set<string> {
  const pairs = new Set<string>();
  for (const key of recurrenceKeys) {
    if (!key.startsWith("rec:")) continue;
    const body = key.slice(4, key.length - 8);
    const cut = body.indexOf(":");
    pairs.add(`${body.slice(0, cut)}\u0000${body.slice(cut + 1)}`);
  }
  return pairs;
}

async function readOpenPlanCategories(
  tx: Transaction,
  p: { familyId: string; month: string },
): Promise<Set<string>> {
  const rows = (
    await tx.query<{ name: string }>(
      `SELECT DISTINCT c.name FROM monthly_items m
       JOIN categories c ON c.household_id=m.household_id AND c.id=m.category_id
       WHERE m.household_id=$1 AND to_char(m.month,'YYYY-MM')=$2
         AND NOT m.derived AND NOT m.archived AND m.status<>'done'
         AND m.purpose IN ('expense','card')`,
      [p.familyId, p.month],
    )
  ).rows;
  return new Set(rows.map((r) => r.name));
}

export async function readEverydayRates(
  tx: Transaction,
  p: {
    familyId: string;
    today: string;
    recurrenceKeys: readonly string[];
    declaredWeekly?: bigint | null;
  },
): Promise<{ cash: Rate | null; cards: Map<string, Rate> }> {
  const to = mondayOf(p.today);
  const from = addDays(to, -7 * WEEKS_WINDOW);
  const [spend, openCategories] = await Promise.all([
    readRealizedSpend(tx, { familyId: p.familyId, from, to }),
    readOpenPlanCategories(tx, {
      familyId: p.familyId,
      month: p.today.slice(0, 7),
    }),
  ]);
  const recurring = recurrencePairs(p.recurrenceKeys);
  const byScope = new Map<string, { date: string; cents: bigint }[]>();
  for (const r of spend) {
    if (recurring.has(`${r.scope}\u0000${r.merchant}`)) continue;
    if (r.categoryName !== null && openCategories.has(r.categoryName)) continue;
    const rows = byScope.get(r.scope) ?? [];
    rows.push({ date: r.date, cents: r.cents });
    byScope.set(r.scope, rows);
  }
  let cash: Rate | null = null;
  const cards = new Map<string, Rate>();
  for (const [scope, rows] of byScope) {
    const rate = weeklyRate(weeklyTotals({ rows, windowStart: from }));
    if (!rate) continue;
    if (scope === "cash") cash = rate;
    else cards.set(scope, rate);
  }
  if (!cash && p.declaredWeekly != null)
    cash = { nom: p.declaredWeekly, cons: p.declaredWeekly };
  return { cash, cards };
}
