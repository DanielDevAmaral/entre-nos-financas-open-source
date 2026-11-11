import type { Transaction } from "@electric-sql/pglite";
import { WEEKS_WINDOW, weeklyRate, weeklyTotals } from "../domain/everyday.ts";
import { addDays, mondayOf } from "../domain/day.ts";
import { readRealizedSpend, type RealizedSpend } from "./realized-spend.ts";

// Ritmo de sempre do dia a dia (referência do Copiloto): mediana das 8
// semanas completas antes da semana de hoje, somando conta e cartão pela data
// da compra. Fica de fora o que já está nas contas previstas, para não contar
// duas vezes: categorias fixas, categorias com conta no mês (paga ou não) e
// recorrências que o app já prevê. Só leitura, por família.

type Excluded = "fixed" | "bill" | "recurring" | null;
type Classified = RealizedSpend & { excluded: Excluded };
type Input = {
  familyId: string;
  today: string;
  recurrenceKeys: readonly string[];
  declaredWeekly?: bigint | null;
};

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

async function readExcludedCategories(
  tx: Transaction,
  p: { familyId: string; month: string },
): Promise<{ fixed: Set<string>; bill: Set<string> }> {
  const rows = (
    await tx.query<{ name: string; fixed: boolean }>(
      `SELECT c.name,true AS fixed FROM categories c WHERE c.household_id=$1 AND c.fixed
       UNION
       SELECT c.name,false AS fixed FROM monthly_items m
       JOIN categories c ON c.household_id=m.household_id AND c.id=m.category_id
       WHERE m.household_id=$1 AND to_char(m.month,'YYYY-MM')=$2
         AND NOT m.derived AND NOT m.archived
         AND m.purpose IN ('expense','card')`,
      [p.familyId, p.month],
    )
  ).rows;
  return {
    fixed: new Set(rows.filter((r) => r.fixed).map((r) => r.name)),
    bill: new Set(rows.filter((r) => !r.fixed).map((r) => r.name)),
  };
}

async function classifySpend(tx: Transaction, p: Input) {
  const to = mondayOf(p.today);
  const from = addDays(to, -7 * WEEKS_WINDOW);
  const [spend, cats] = await Promise.all([
    readRealizedSpend(tx, { familyId: p.familyId, from, to }),
    readExcludedCategories(tx, { familyId: p.familyId, month: p.today.slice(0, 7) }),
  ]);
  const recurring = recurrencePairs(p.recurrenceKeys);
  const rows: Classified[] = spend.map((r) => ({
    ...r,
    excluded: recurring.has(`${r.scope}\u0000${r.merchant}`)
      ? "recurring"
      : r.categoryName !== null && cats.fixed.has(r.categoryName)
        ? "fixed"
        : r.categoryName !== null && cats.bill.has(r.categoryName)
          ? "bill"
          : null,
  }));
  return { from, rows };
}

const median = (rows: readonly Classified[], from: string) =>
  weeklyRate(
    weeklyTotals({ rows: rows.map((r) => ({ date: r.date, cents: r.cents })), windowStart: from }),
  )?.nom ?? null;

export async function readUsualWeekly(tx: Transaction, p: Input): Promise<bigint | null> {
  const { from, rows } = await classifySpend(tx, p);
  return median(rows.filter((r) => r.excluded === null), from) ?? p.declaredWeekly ?? null;
}

// Raio-x do ritmo de sempre (só leitura, para conferir o número): o que entra,
// o que ficou de fora e por quê, e o ritmo simulado sem o gasto sem categoria.
// weekly de cada grupo = total nas 8 semanas / 8 (a mediana não se reparte).
export async function readUsualBreakdown(tx: Transaction, p: Input) {
  const { from, rows } = await classifySpend(tx, p);
  const included = rows.filter((r) => r.excluded === null);
  const groups = new Map<string, { label: string; categorized: boolean; excluded: Excluded; total: bigint; count: number }>();
  for (const r of rows) {
    const label = r.categoryName ?? `Sem categoria: ${r.merchant}`;
    const key = `${r.excluded ?? "in"}\u0000${label}`;
    const g = groups.get(key) ?? { label, categorized: r.categoryName !== null, excluded: r.excluded, total: 0n, count: 0 };
    g.total += r.cents;
    g.count += 1;
    groups.set(key, g);
  }
  const list = [...groups.values()]
    .sort((a, b) => (a.total < b.total ? 1 : a.total > b.total ? -1 : 0))
    .map((g) => ({
      label: g.label,
      excluded: g.excluded,
      count: g.count,
      total_cents: g.total.toString(),
      weekly_cents: (g.total / BigInt(WEEKS_WINDOW)).toString(),
    }));
  const big = (v: bigint | null) => (v === null ? null : v.toString());
  return {
    window: { from, to: mondayOf(p.today) },
    usual_weekly_cents: big(median(included, from)),
    simulated: {
      without_uncategorized_cents: big(median(included.filter((r) => r.categoryName !== null), from)),
      without_any_exclusion_cents: big(median(rows, from)),
    },
    included: list.filter((g) => g.excluded === null).slice(0, 15),
    excluded: list.filter((g) => g.excluded !== null).slice(0, 15),
  };
}
