import { billOf, type CycleVersion } from "./card-competence.ts";
import { addDays } from "./day.ts";
import { outFlow, type ReconciledFlow } from "./projection-reconcile-shared.ts";

export type Rate = { nom: bigint; cons: bigint };
export type EverydayCard = { rate: Rate; versions: readonly CycleVersion[] };

const MIN_WEEKS = 4;
export const WEEKS_WINDOW = 8;

function dayDiff(from: string, to: string): number {
  const ms = Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z");
  return Math.round(ms / 86_400_000);
}

// Totais por semana (seg a dom) da janela que começa em `windowStart`, da mais
// antiga para a mais nova. Datas fora da janela são ignoradas.
export function weeklyTotals(p: {
  rows: readonly { date: string; cents: bigint }[];
  windowStart: string;
}): bigint[] {
  const totals: bigint[] = Array.from({ length: WEEKS_WINDOW }, () => 0n);
  for (const r of p.rows) {
    const i = Math.floor(dayDiff(p.windowStart, r.date) / 7);
    if (i >= 0 && i < WEEKS_WINDOW) totals[i] += r.cents;
  }
  return totals.map((t) => (t < 0n ? 0n : t));
}

// Ritmo semanal: conta só a partir da primeira semana com gasto; com menos de
// 4 semanas de histórico não há estimativa. nom = mediana (média inteira dos
// dois do meio quando par); cons = o maior entre a mediana e a média.
export function weeklyRate(weeks: readonly bigint[]): Rate | null {
  const first = weeks.findIndex((w) => w > 0n);
  if (first < 0) return null;
  const used = weeks.slice(first);
  if (used.length < MIN_WEEKS) return null;
  const sorted = [...used].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = sorted.length >> 1;
  const nom =
    sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2n;
  const mean = used.reduce((a, b) => a + b, 0n) / BigInt(used.length);
  return { nom, cons: nom > mean ? nom : mean };
}

function versionAt(
  versions: readonly CycleVersion[],
  day: string,
): CycleVersion | null {
  return (
    versions.find(
      (v) =>
        v.valid_from <= day && (v.valid_until === null || day <= v.valid_until),
    ) ?? null
  );
}

const EXPLAIN = "Gasto do dia a dia estimado pelas últimas semanas.";
const EXPLAIN_CARD =
  "Gasto do dia a dia no cartão estimado pelas últimas semanas.";

// Gasto do dia a dia futuro: PIX/débito vira um fluxo por dia; cartão vira um
// fluxo próprio no vencimento da fatura em que o dia cai (billOf), só se ela
// vence no horizonte. Fica separado da fatura para ela manter a qualidade.
export function everydayFlows(p: {
  today: string;
  horizonEnd: string;
  cash: Rate | null;
  cards: ReadonlyMap<string, EverydayCard>;
}): ReconciledFlow[] {
  const flows: ReconciledFlow[] = [];
  const byBill = new Map<string, Rate & { due: string }>();
  for (
    let day = addDays(p.today, 1);
    day <= p.horizonEnd;
    day = addDays(day, 1)
  ) {
    let nom = (p.cash?.nom ?? 0n) / 7n;
    let cons = (p.cash?.cons ?? 0n) / 7n;
    for (const [card, { rate, versions }] of p.cards) {
      const version = versionAt(versions, day);
      const bill = version ? billOf(day, version) : null;
      if (!bill) {
        nom += rate.nom / 7n;
        cons += rate.cons / 7n;
        continue;
      }
      if (bill.dueDate > p.horizonEnd) continue;
      const key = `${card}:${bill.month}`;
      const acc = byBill.get(key) ?? { nom: 0n, cons: 0n, due: bill.dueDate };
      byBill.set(key, {
        nom: acc.nom + rate.nom / 7n,
        cons: acc.cons + rate.cons / 7n,
        due: acc.due,
      });
    }
    if (nom > 0n || cons > 0n)
      flows.push(
        outFlow(
          `day:${day}`,
          day,
          nom,
          day,
          cons,
          "estimated",
          ["everyday"],
          EXPLAIN,
        ),
      );
  }
  for (const [key, { nom, cons, due }] of byBill)
    if (nom > 0n || cons > 0n)
      flows.push(
        outFlow(
          `day:card:${key}`,
          due,
          nom,
          due,
          cons,
          "estimated",
          ["everyday"],
          EXPLAIN_CARD,
        ),
      );
  return flows;
}
