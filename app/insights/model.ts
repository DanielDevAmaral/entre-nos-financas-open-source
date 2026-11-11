// Modelo puro do Panorama: recortes por período, ordenação dos lugares e as
// leituras curtas de cada bloco. Sem React; recebe o fio de GET family/insights.
import type { InsightsWire } from "../../src/server/insights.ts";
import { ddmm } from "../month/format.ts";

export type Money = (cents: bigint) => string;
type Place = InsightsWire["places"]["quarter"][number];
type CategoryRow = InsightsWire["categories"]["month"][number];

const SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const shortMonth = (month: string) => SHORT[Number(month.slice(5, 7)) - 1];

export type MonthRange = "tri" | "sem" | "ano";
export type BalanceRange = "d30" | "d90" | "ano";
export type CategoryPeriod = "month" | "lastMonth" | "quarter";
export type PlacePeriod = "quarter" | "year";
export type PlaceOrder = "visits" | "average" | "last" | "total";

export function monthsIn(w: InsightsWire, range: MonthRange) {
  const n = { tri: 3, sem: 6, ano: 12 }[range];
  return w.months.slice(-n);
}

export function inOutReading(w: InsightsWire, range: MonthRange): string {
  const neg = monthsIn(w, range)
    .filter((m) => m.month < w.today.slice(0, 7) && BigInt(m.out) > BigInt(m.in))
    .map((m) => shortMonth(m.month));
  return neg.length
    ? `Saiu mais do que entrou em ${neg.join(", ")}.`
    : "Entrou mais do que saiu em todos os meses fechados.";
}

export function balanceIn(w: InsightsWire, range: BalanceRange) {
  const days = { d30: 30, d90: 90, ano: 365 }[range];
  return w.balance.slice(-(days + 1));
}

export function balanceReading(
  points: { day: string; cents: string }[],
  money: Money,
): string {
  if (!points.length) return "";
  const low = points.reduce((a, p) => (BigInt(p.cents) < BigInt(a.cents) ? p : a));
  return `Menor saldo no período: ${money(BigInt(low.cents))}, em ${ddmm(low.day)}.`;
}

export function categoryReading(rows: CategoryRow[], money: Money): string {
  const up = rows
    .filter((r) => r.prev !== null && BigInt(r.cents) - BigInt(r.prev) >= 5000n && BigInt(r.cents) * 4n > BigInt(r.prev) * 5n)
    .slice(0, 3)
    .map((r) => `${r.name.toLowerCase()} +${money(BigInt(r.cents) - BigInt(r.prev!))}`);
  return up.length ? `Acima dos mesmos dias do mês passado: ${up.join(", ")}.` : "";
}

export function fixedReading(w: InsightsWire): string {
  const fixed = BigInt(w.fixed.fixed), everyday = BigInt(w.fixed.everyday);
  const total = fixed + everyday;
  if (total === 0n) return "";
  if (fixed === 0n) return "Nenhuma categoria está marcada como fixa ainda.";
  return `${(everyday * 100n) / total}% do que saiu é dia a dia: é onde dá para mexer.`;
}

const WEEKDAY = ["domingos", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"];

// Dia da semana que mais pesa no mês (média por ocorrência), se destoa.
export function daysReading(w: InsightsWire, money: Money): string {
  const month = w.today.slice(0, 7);
  const by = Array.from({ length: 7 }, () => ({ total: 0n, n: 0n }));
  w.days.forEach((v, i) => {
    if (v === null) return;
    const wd = new Date(`${month}-${String(i + 1).padStart(2, "0")}T12:00:00Z`).getUTCDay();
    by[wd].total += BigInt(v);
    by[wd].n += 1n;
  });
  const avg = by.map((b) => (b.n ? b.total / b.n : 0n));
  const all = by.reduce((a, b) => a + b.total, 0n);
  const count = by.reduce((a, b) => a + b.n, 0n);
  if (count < 7n) return "";
  const top = avg.indexOf(avg.reduce((a, b) => (b > a ? b : a)));
  const others = (all - by[top].total) / (count - by[top].n || 1n);
  const diff = avg[top] - others;
  return diff >= 5000n ? `Os ${WEEKDAY[top]} pesam mais: em média ${money(diff)} acima dos outros dias.` : "";
}

export function sortPlaces(list: Place[], order: PlaceOrder): Place[] {
  const key = (p: Place): bigint | number | string =>
    order === "visits" ? p.visits : order === "last" ? p.last : BigInt(order === "average" ? p.average : p.total);
  return [...list].sort((a, b) => {
    const x = key(a), y = key(b);
    return x < y ? 1 : x > y ? -1 : 0;
  });
}

// Muitas compras pequenas: os lugares com mais visitas e média baixa.
export function placesReading(list: Place[], money: Money): string {
  const small = list.filter((p) => p.visits >= 8 && BigInt(p.average) < 10000n).sort((a, b) => b.visits - a.visits).slice(0, 2);
  if (!small.length) return "";
  const total = small.reduce((a, p) => a + BigInt(p.total), 0n);
  const visits = small.reduce((a, p) => a + p.visits, 0);
  const names = small.map((p) => p.label).join(" e ");
  return `${names} ${small.length > 1 ? "somam" : "soma"} ${money(total)}: muitas compras pequenas, ${visits} vezes no período.`;
}
