// Inteligência pura de Hábitos: projeção de ritmo, perfil por dia da semana,
// tendência de categorias entre meses fechados, gastos formiguinha, alavancas
// de simulação e descobertas acionáveis. Sem React; valores em centavos (bigint).
import { NO_CATEGORY } from "../../src/domain/insights.ts";
import type { InsightsWire } from "../../src/server/insights.ts";
import type { IconName } from "../ds/icon.tsx";
import type { InsightTone } from "../ds/insight-card.tsx";
import {
  monthsIn,
  shortMonth,
  type Money,
  type MonthRange,
  type PlacePeriod,
} from "./model.ts";

export type HabitView = "insights" | "where" | "rhythm" | "flow" | "investments";

type Place = InsightsWire["places"]["quarter"][number];

const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
const WEEKDAY_FULL = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
] as const;

const sumBig = (xs: readonly bigint[]) => xs.reduce((a, b) => a + b, 0n);

export type MonthPace = {
  elapsedDays: number;
  totalDays: number;
  fixedCents: bigint;
  everydayCents: bigint;
  spentSoFarCents: bigint;
  projectedEverydayCents: bigint;
  projectedTotalCents: bigint;
  avgOutCents: bigint;
  diffVsAvgCents: bigint;
  pctVsAvg: number;
};

/**
 * Projeta como o mês atual tende a fechar mantendo as contas fixas intactas e
 * estendendo o ritmo atual do dia a dia até o último dia do mês.
 */
export function buildMonthPace(data: InsightsWire): MonthPace | null {
  if (!data.current || data.future || !data.summary) return null;
  const elapsedDays = Number(data.today.slice(8, 10));
  const totalDays = data.days.length;
  if (elapsedDays < 5 || totalDays <= 0) return null;

  const rawFixed = BigInt(data.fixed.fixed);
  const rawEveryday = BigInt(data.fixed.everyday);
  const fixedCents = rawFixed > 0n ? rawFixed : 0n;
  const everydayCents = rawEveryday > 0n ? rawEveryday : 0n;
  const spentSoFarCents = fixedCents + everydayCents;
  const projectedEverydayCents =
    (everydayCents * BigInt(totalDays)) / BigInt(elapsedDays);
  const projectedTotalCents = fixedCents + projectedEverydayCents;
  const avgOutCents = BigInt(data.summary.avgOut);
  const diffVsAvgCents = projectedTotalCents - avgOutCents;
  const pctVsAvg =
    avgOutCents > 0n ? Number((diffVsAvgCents * 100n) / avgOutCents) : 0;

  return {
    elapsedDays,
    totalDays,
    fixedCents,
    everydayCents,
    spentSoFarCents,
    projectedEverydayCents,
    projectedTotalCents,
    avgOutCents,
    diffVsAvgCents,
    pctVsAvg,
  };
}

export type WeekdayBucket = {
  index: number;
  shortLabel: string;
  label: string;
  totalCents: bigint;
  avgCents: bigint;
  typicalCents: bigint;
  medianCents: bigint;
  count: number;
  isWeekend: boolean;
};

export type PeakDay = {
  dayNumber: number;
  weekdayLabel: string;
  cents: bigint;
};

export type WeekdayProfile = {
  weekdays: WeekdayBucket[];
  elapsedDays: number;
  windowDays: number;
  fromServer: boolean;
  zeroSpendDays: number;
  activeDays: number;
  totalCents: bigint;
  dailyAvgCents: bigint;
  weekendAvgCents: bigint;
  weekdayAvgCents: bigint;
  weekendTypicalCents: bigint;
  weekdayTypicalCents: bigint;
  weekendTotalCents: bigint;
  weekdayTotalCents: bigint;
  heaviestWeekday: WeekdayBucket | null;
  peakDay: PeakDay | null;
  totalPeakDay: PeakDay | null;
};

function trimmedAvg(values: readonly bigint[]): bigint {
  if (values.length < 2) return 0n;
  let max = values[0]!;
  let total = 0n;
  for (const v of values) {
    total += v;
    if (v > max) max = v;
  }
  return (total - max) / BigInt(values.length - 1);
}

function medianCentsOf(values: readonly bigint[]): bigint {
  if (values.length === 0) return 0n;
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2n;
}

/**
 * Perfil de gastos do dia a dia no mês e por dia da semana. Quando o servidor
 * envia `weekdayHabits`, usa a janela de 90 dias sem contas fixas nem picos
 * isolados; senão aplica a mesma regra sobre `everydayDays` / `days`.
 */
export function buildWeekdayProfile(data: InsightsWire): WeekdayProfile {
  const month = data.today.slice(0, 7);
  const everydayDays = data.everydayDays ?? data.days;
  const monthBuckets = Array.from({ length: 7 }, () => [] as bigint[]);

  let elapsedDays = 0;
  let zeroSpendDays = 0;
  let activeDays = 0;
  let totalCents = 0n;
  let peakDay: PeakDay | null = null;
  let totalPeakDay: PeakDay | null = null;

  everydayDays.forEach((raw, i) => {
    if (raw === null) return;
    const dayNumber = i + 1;
    const cents = BigInt(raw);
    const wd = new Date(
      `${month}-${String(dayNumber).padStart(2, "0")}T12:00:00Z`,
    ).getUTCDay();
    elapsedDays += 1;
    if (cents <= 0n) zeroSpendDays += 1;
    else activeDays += 1;
    totalCents += cents;
    monthBuckets[wd]!.push(cents);
    if (cents > 0n && (!peakDay || cents > peakDay.cents)) {
      peakDay = {
        dayNumber,
        weekdayLabel: WEEKDAY_FULL[wd]!,
        cents,
      };
    }
  });

  data.days.forEach((raw, i) => {
    if (raw === null) return;
    const dayNumber = i + 1;
    const cents = BigInt(raw);
    const wd = new Date(
      `${month}-${String(dayNumber).padStart(2, "0")}T12:00:00Z`,
    ).getUTCDay();
    if (cents > 0n && (!totalPeakDay || cents > totalPeakDay.cents)) {
      totalPeakDay = {
        dayNumber,
        weekdayLabel: WEEKDAY_FULL[wd]!,
        cents,
      };
    }
  });

  const dailyAvgCents = elapsedDays > 0 ? totalCents / BigInt(elapsedDays) : 0n;

  if (data.weekdayHabits) {
    const wh = data.weekdayHabits;
    const weekdays: WeekdayBucket[] = wh.weekdays.map((b) => ({
      index: b.weekday,
      shortLabel: WEEKDAY_SHORT[b.weekday]!,
      label: WEEKDAY_FULL[b.weekday]!,
      totalCents: BigInt(b.total),
      avgCents: BigInt(b.average),
      typicalCents: BigInt(b.typical),
      medianCents: BigInt(b.median),
      count: b.count,
      isWeekend: b.weekday === 0 || b.weekday === 6,
    }));
    const heaviestWeekday =
      wh.heaviest !== null
        ? (weekdays.find((w) => w.index === wh.heaviest) ?? null)
        : null;
    return {
      weekdays,
      elapsedDays,
      windowDays: wh.windowDays,
      fromServer: true,
      zeroSpendDays,
      activeDays,
      totalCents,
      dailyAvgCents,
      weekendAvgCents: BigInt(wh.weekend.average),
      weekdayAvgCents: BigInt(wh.weekday.average),
      weekendTypicalCents: BigInt(wh.weekend.typical),
      weekdayTypicalCents: BigInt(wh.weekday.typical),
      weekendTotalCents: BigInt(wh.weekend.total),
      weekdayTotalCents: BigInt(wh.weekday.total),
      heaviestWeekday,
      peakDay,
      totalPeakDay,
    };
  }

  const weekdays: WeekdayBucket[] = monthBuckets.map((values, index) => {
    const total = sumBig(values);
    const count = values.length;
    return {
      index,
      shortLabel: WEEKDAY_SHORT[index]!,
      label: WEEKDAY_FULL[index]!,
      totalCents: total,
      avgCents: count > 0 ? total / BigInt(count) : 0n,
      typicalCents: trimmedAvg(values),
      medianCents: medianCentsOf(values),
      count,
      isWeekend: index === 0 || index === 6,
    };
  });

  const weekendValues = [...monthBuckets[0]!, ...monthBuckets[6]!];
  const workValues = monthBuckets.slice(1, 6).flat();
  const weekendTotalCents = sumBig(weekendValues);
  const weekdayTotalCents = sumBig(workValues);
  const weekendAvgCents =
    weekendValues.length > 0
      ? weekendTotalCents / BigInt(weekendValues.length)
      : 0n;
  const weekdayAvgCents =
    workValues.length > 0
      ? weekdayTotalCents / BigInt(workValues.length)
      : 0n;
  const weekendTypicalCents = trimmedAvg(weekendValues);
  const weekdayTypicalCents = trimmedAvg(workValues);

  const eligible = weekdays.filter((b) => b.count >= 2);
  let heaviestWeekday: WeekdayBucket | null = null;
  if (elapsedDays >= 14 && eligible.length >= 2) {
    const top = eligible.reduce((best, b) =>
      b.typicalCents > best.typicalCents ? b : best,
    );
    if (top.typicalCents > 0n) {
      const others = eligible.filter((b) => b.index !== top.index);
      const othersTypical =
        sumBig(others.map((b) => b.typicalCents)) / BigInt(others.length);
      if (top.typicalCents - othersTypical >= 3000n) {
        heaviestWeekday = top;
      }
    }
  }

  return {
    weekdays,
    elapsedDays,
    windowDays: elapsedDays,
    fromServer: false,
    zeroSpendDays,
    activeDays,
    totalCents,
    dailyAvgCents,
    weekendAvgCents,
    weekdayAvgCents,
    weekendTypicalCents,
    weekdayTypicalCents,
    weekendTotalCents,
    weekdayTotalCents,
    heaviestWeekday,
    peakDay,
    totalPeakDay,
  };
}

export type CategoryCreepRow = {
  name: string;
  previousAvgCents: bigint;
  recentAvgCents: bigint;
  deltaCents: bigint;
  pct: number;
};

export type CategoryCreep = {
  risers: CategoryCreepRow[];
  fallers: CategoryCreepRow[];
  previousMonths: string[];
  recentMonths: string[];
};

/**
 * Compara categorias nos últimos meses fechados contra a janela anterior
 * (3 vs 3 ou 2 vs 2), ignorando meses iniciais vazios e "Sem categoria".
 */
export function buildCategoryCreep(data: InsightsWire): CategoryCreep {
  const currentMonth = data.today.slice(0, 7);
  const closedAll = data.months.filter((m) => m.month < currentMonth);
  const firstActive = closedAll.findIndex(
    (m) => BigInt(m.in) !== 0n || BigInt(m.out) !== 0n,
  );
  const closed = (firstActive >= 0 ? closedAll.slice(firstActive) : []).map(
    (m) => m.month,
  );

  if (closed.length < 4) {
    return { risers: [], fallers: [], previousMonths: [], recentMonths: [] };
  }

  const k = closed.length >= 6 ? 3 : 2;
  const recentMonths = closed.slice(-k);
  const previousMonths = closed.slice(-2 * k, -k);
  const prevSet = new Set(previousMonths);
  const recentSet = new Set(recentMonths);

  const byCategory = new Map<string, { prev: bigint; recent: bigint }>();
  for (const row of data.categoryMonths) {
    if (row.name === NO_CATEGORY) continue;
    const isPrev = prevSet.has(row.month);
    const isRecent = recentSet.has(row.month);
    if (!isPrev && !isRecent) continue;
    const cur = byCategory.get(row.name) ?? { prev: 0n, recent: 0n };
    const cents = BigInt(row.cents);
    if (isPrev) cur.prev += cents;
    if (isRecent) cur.recent += cents;
    byCategory.set(row.name, cur);
  }

  const divisor = BigInt(k);
  const risers: CategoryCreepRow[] = [];
  const fallers: CategoryCreepRow[] = [];

  for (const [name, totals] of byCategory) {
    const previousAvgCents = totals.prev / divisor;
    const recentAvgCents = totals.recent / divisor;
    const deltaCents = recentAvgCents - previousAvgCents;
    const pct =
      previousAvgCents > 0n
        ? Number((deltaCents * 100n) / previousAvgCents)
        : recentAvgCents > 0n
          ? 100
          : 0;
    const item: CategoryCreepRow = {
      name,
      previousAvgCents,
      recentAvgCents,
      deltaCents,
      pct,
    };
    if (deltaCents >= 8000n && pct >= 20) risers.push(item);
    else if (deltaCents <= -8000n && pct <= -20) fallers.push(item);
  }

  risers.sort((a, b) =>
    a.deltaCents < b.deltaCents ? 1 : a.deltaCents > b.deltaCents ? -1 : 0,
  );
  fallers.sort((a, b) =>
    a.deltaCents < b.deltaCents ? -1 : a.deltaCents > b.deltaCents ? 1 : 0,
  );

  return { risers, fallers, previousMonths, recentMonths };
}

export type SmallFrequentPlaces = {
  places: Place[];
  totalCents: bigint;
  totalVisits: number;
  monthlyAvgCents: bigint;
  annualCents: bigint;
  quarterCutSavingsMonthly: bigint;
};

/**
 * "Gastos formiguinha": lugares com pelo menos 5 visitas, ticket médio até
 * R$ 120 e total mínimo de R$ 150 no recorte (padrão 3 meses).
 */
export function buildSmallFrequentPlaces(
  list: readonly Place[],
  months = 3,
): SmallFrequentPlaces {
  const filtered = list
    .filter(
      (p) =>
        p.visits >= 5 &&
        BigInt(p.average) <= 12000n &&
        BigInt(p.total) >= 15000n,
    )
    .sort((a, b) => {
      const ta = BigInt(a.total);
      const tb = BigInt(b.total);
      if (ta !== tb) return tb > ta ? 1 : -1;
      return b.visits - a.visits;
    });

  const totalCents = sumBig(filtered.map((p) => BigInt(p.total)));
  const totalVisits = filtered.reduce((acc, p) => acc + p.visits, 0);
  const safeMonths = BigInt(Math.max(1, months));
  const monthlyAvgCents = totalCents / safeMonths;
  const annualCents = monthlyAvgCents * 12n;
  const quarterCutSavingsMonthly = monthlyAvgCents / 4n;

  return {
    places: filtered,
    totalCents,
    totalVisits,
    monthlyAvgCents,
    annualCents,
    quarterCutSavingsMonthly,
  };
}

export type PlaceStats = {
  totalCents: bigint;
  avgCents: bigint;
  visitsPerMonth: number;
  daysBetween: number;
  annualCents: bigint;
  frequencyLabel: string;
};

export function buildPlaceStats(place: Place, period: PlacePeriod): PlaceStats {
  const windowDays = period === "year" ? 365 : 90;
  const windowMonths = period === "year" ? 12 : 3;
  const totalCents = BigInt(place.total);
  const avgCents = BigInt(place.average);
  const visitsPerMonth = Number((place.visits / windowMonths).toFixed(1));
  const daysBetween =
    place.visits > 0
      ? Math.max(1, Math.round(windowDays / place.visits))
      : windowDays;
  const annualCents = period === "year" ? totalCents : totalCents * 4n;

  let frequencyLabel: string;
  if (daysBetween <= 2) {
    frequencyLabel = "quase todo dia";
  } else if (daysBetween <= 8) {
    const perWeek = Math.max(1, Math.round(7 / daysBetween));
    frequencyLabel =
      perWeek === 1 ? "~1x por semana" : `~${perWeek}x por semana`;
  } else if (visitsPerMonth >= 1.5) {
    frequencyLabel = `~${Math.round(visitsPerMonth)}x por mês`;
  } else if (daysBetween <= 45) {
    frequencyLabel = `a cada ~${daysBetween} dias`;
  } else {
    frequencyLabel = `${place.visits}x no período`;
  }

  return {
    totalCents,
    avgCents,
    visitsPerMonth,
    daysBetween,
    annualCents,
    frequencyLabel,
  };
}

export type CategoryHistoryPoint = {
  month: string;
  short: string;
  cents: bigint;
  isCurrent: boolean;
};

export type CategoryHistory = {
  points: CategoryHistoryPoint[];
  closedAvgCents: bigint;
  totalCents: bigint;
  peakMonth: CategoryHistoryPoint | null;
};

export function buildCategoryHistory(
  data: InsightsWire,
  name: string,
  maxMonths = 6,
): CategoryHistory {
  const currentMonth = data.today.slice(0, 7);
  const months = data.months.slice(-maxMonths).map((m) => m.month);
  const byMonth = new Map<string, bigint>();
  for (const row of data.categoryMonths) {
    if (row.name !== name) continue;
    byMonth.set(row.month, (byMonth.get(row.month) ?? 0n) + BigInt(row.cents));
  }

  const points: CategoryHistoryPoint[] = months.map((month) => ({
    month,
    short: shortMonth(month) ?? month.slice(5, 7),
    cents: byMonth.get(month) ?? 0n,
    isCurrent: month === currentMonth,
  }));

  const closed = points.filter((p) => !p.isCurrent);
  const closedAvgCents =
    closed.length > 0
      ? sumBig(closed.map((p) => p.cents)) / BigInt(closed.length)
      : 0n;
  const totalCents = sumBig(points.map((p) => p.cents));
  const peakCandidate = points.reduce<CategoryHistoryPoint | null>(
    (best, p) => (!best || p.cents > best.cents ? p : best),
    null,
  );
  const peakMonth =
    peakCandidate && peakCandidate.cents > 0n ? peakCandidate : null;

  return { points, closedAvgCents, totalCents, peakMonth };
}

export type FlowMonthRow = {
  month: string;
  short: string;
  inCents: bigint;
  outCents: bigint;
  keptCents: bigint;
  keptPct: number | null;
  isCurrent: boolean;
  vsAvgOutCents: bigint | null;
};

export type FlowMonthsSummary = {
  rows: FlowMonthRow[];
  closedCount: number;
  positiveCount: number;
  negativeCount: number;
  bestMonth: FlowMonthRow | null;
  tightestMonth: FlowMonthRow | null;
};

export function buildFlowMonths(
  data: InsightsWire,
  range: MonthRange,
): FlowMonthsSummary {
  const currentMonth = data.today.slice(0, 7);
  const avgOut = data.summary ? BigInt(data.summary.avgOut) : null;

  const rows: FlowMonthRow[] = monthsIn(data, range).map((m) => {
    const inCents = BigInt(m.in);
    const outCents = BigInt(m.out);
    const keptCents = inCents - outCents;
    const keptPct =
      inCents > 0n ? Number((keptCents * 100n) / inCents) : null;
    const isCurrent = data.current && m.month === currentMonth;
    const vsAvgOutCents =
      !isCurrent && avgOut !== null && avgOut > 0n ? outCents - avgOut : null;
    return {
      month: m.month,
      short: shortMonth(m.month) ?? m.month.slice(5, 7),
      inCents,
      outCents,
      keptCents,
      keptPct,
      isCurrent,
      vsAvgOutCents,
    };
  });

  const closed = rows.filter(
    (r) => !r.isCurrent && (r.inCents > 0n || r.outCents > 0n),
  );
  const positiveCount = closed.filter((r) => r.keptCents >= 0n).length;
  const negativeCount = closed.length - positiveCount;
  const bestMonth = closed.reduce<FlowMonthRow | null>(
    (best, r) => (!best || r.keptCents > best.keptCents ? r : best),
    null,
  );
  const tightestMonth = closed.reduce<FlowMonthRow | null>(
    (worst, r) => (!worst || r.keptCents < worst.keptCents ? r : worst),
    null,
  );

  return {
    rows,
    closedCount: closed.length,
    positiveCount,
    negativeCount,
    bestMonth,
    tightestMonth,
  };
}

export type BalancePointSummary = {
  day: string;
  cents: bigint;
};

export type BalanceSummary = {
  earliest: BalancePointSummary;
  latest: BalancePointSummary;
  lowest: BalancePointSummary;
  highest: BalancePointSummary;
  deltaCents: bigint;
};

export function buildBalanceSummary(
  points: readonly { day: string; cents: string }[],
): BalanceSummary | null {
  if (points.length < 2) return null;
  const parsed = points.map((p) => ({ day: p.day, cents: BigInt(p.cents) }));
  const earliest = parsed[0]!;
  const latest = parsed[parsed.length - 1]!;
  let lowest = earliest;
  let highest = earliest;
  for (const p of parsed) {
    if (p.cents < lowest.cents) lowest = p;
    if (p.cents > highest.cents) highest = p;
  }
  return {
    earliest,
    latest,
    lowest,
    highest,
    deltaCents: latest.cents - earliest.cents,
  };
}

export type DiscoveryGroup = "attention" | "savings" | "positive";

export type DiscoveryEvidence = {
  label: string;
  value: string;
  sub?: string;
};

export type HabitDiscovery = {
  id: string;
  group: DiscoveryGroup;
  tone: InsightTone;
  icon: IconName;
  eyebrow: string;
  title: string;
  detail: string;
  metric?: string;
  savingsMonthlyCents?: bigint;
  savingsHint?: string;
  evidence: DiscoveryEvidence[];
  targetView?: HabitView;
  targetLabel?: string;
  juditePrompt: string;
};

/**
 * Gera descobertas reais sobre os hábitos da família com evidências numéricas,
 * alavancas de economia e próximo passo prático.
 */
export function buildHabitDiscoveries(
  data: InsightsWire,
  money: Money,
): HabitDiscovery[] {
  const discoveries: HabitDiscovery[] = [];
  const monthName = shortMonth(data.today.slice(0, 7)) ?? "este mês";

  // 1. Ritmo projetado do mês atual
  const pace = buildMonthPace(data);
  if (
    pace &&
    pace.avgOutCents > 0n &&
    (pace.diffVsAvgCents >= 15000n || pace.diffVsAvgCents <= -15000n) &&
    Math.abs(pace.pctVsAvg) >= 10
  ) {
    const over = pace.diffVsAvgCents > 0n;
    const absDiff = over ? pace.diffVsAvgCents : -pace.diffVsAvgCents;
    discoveries.push({
      id: "pace",
      group: over ? "attention" : "positive",
      tone: over ? "warn" : "ok",
      icon: over ? "alert" : "check",
      eyebrow: "Ritmo do mês",
      title: over
        ? `Nesse ritmo, ${monthName} tende a fechar ${money(absDiff)} acima da sua média.`
        : `Ritmo mais leve: ${monthName} caminha para fechar ${money(absDiff)} abaixo da média.`,
      detail: `Nos primeiros ${pace.elapsedDays} dias, o dia a dia soma ${money(pace.everydayCents)}. Mantendo esse passo até o dia ${pace.totalDays}, a saída total fica perto de ${money(pace.projectedTotalCents)}.`,
      metric: `${over ? "+" : "-"}${Math.abs(pace.pctVsAvg)}% vs média`,
      savingsMonthlyCents: over ? absDiff : undefined,
      savingsHint: over
        ? `Voltar para a média libera ${money(absDiff)} neste mês.`
        : undefined,
      evidence: [
        { label: "Gasto até hoje", value: money(pace.spentSoFarCents) },
        { label: "Contas fixas", value: money(pace.fixedCents) },
        {
          label: "Projeção do dia a dia",
          value: money(pace.projectedEverydayCents),
          sub: `baseado em ${pace.elapsedDays} dias`,
        },
        { label: "Sua média mensal", value: money(pace.avgOutCents) },
      ],
      targetView: "flow",
      targetLabel: "Ver fluxo e saldo",
      juditePrompt:
        "Nosso ritmo de gastos neste mês está diferente da média. O que está puxando essa diferença e o que dá para ajustar ainda este mês?",
    });
  }

  // 2. Hábito que acelerou nos últimos meses fechados
  const creep = buildCategoryCreep(data);
  if (creep.risers.length > 0) {
    const top = creep.risers.slice(0, 3);
    const totalDelta = sumBig(top.map((r) => r.deltaCents));
    const names = top.map((r) => r.name).join(" e ");
    const prevSpan = creep.previousMonths.map(shortMonth).join(", ");
    const recentSpan = creep.recentMonths.map(shortMonth).join(", ");
    discoveries.push({
      id: "creep",
      group: "attention",
      tone: "accent",
      icon: "up",
      eyebrow: "Hábito em alta",
      title: `${names} ${top.length > 1 ? "subiram" : "subiu"} ${money(totalDelta)}/mês nos últimos meses.`,
      detail: `Comparando ${recentSpan} com ${prevSpan}, esse gasto deixou de ser exceção e virou novo patamar.`,
      metric: `+${money(totalDelta)}/mês`,
      savingsMonthlyCents: totalDelta,
      savingsHint: `Voltar ao patamar anterior economiza ${money(totalDelta * 12n)}/ano.`,
      evidence: top.map((r) => ({
        label: r.name,
        value: `+${money(r.deltaCents)}/mês`,
        sub: `${money(r.previousAvgCents)} → ${money(r.recentAvgCents)} (+${r.pct}%)`,
      })),
      targetView: "rhythm",
      targetLabel: "Ver evolução mensal",
      juditePrompt: `Notei que ${names} subiu nos últimos meses (${money(totalDelta)}/mês a mais). O que mudou nesses gastos e como podemos retomar o nível anterior?`,
    });
  }

  // 3. Gastos formiguinha (muitas compras pequenas)
  const small = buildSmallFrequentPlaces(data.places.quarter, 3);
  if (small.places.length > 0) {
    const topNames = small.places
      .slice(0, 2)
      .map((p) => p.label)
      .join(" e ");
    discoveries.push({
      id: "small_frequent",
      group: "savings",
      tone: "warn",
      icon: "card",
      eyebrow: "Gastos formiguinha",
      title: `${topNames} somam ${money(small.totalCents)} em compras pequenas frequentes.`,
      detail: `Foram ${small.totalVisits} idas ou pedidos nos últimos 3 meses — o equivalente a ${money(small.annualCents)} em 12 meses.`,
      metric: `${money(small.monthlyAvgCents)}/mês`,
      savingsMonthlyCents: small.quarterCutSavingsMonthly,
      savingsHint: `Cortar 1 em cada 4 compras aqui libera ~${money(small.quarterCutSavingsMonthly)}/mês (${money(small.quarterCutSavingsMonthly * 12n)}/ano).`,
      evidence: small.places.slice(0, 4).map((p) => ({
        label: p.label,
        value: money(BigInt(p.total)),
        sub: `${p.visits}x · média ${money(BigInt(p.average))}`,
      })),
      targetView: "where",
      targetLabel: "Explorar lugares",
      juditePrompt: `Nossos gastos frequentes de valor baixo (${topNames}) estão somando ${money(small.monthlyAvgCents)} por mês. Como reduzir a frequência sem perder conforto?`,
    });
  }

  // 4. Categorias que subiram neste mês vs mesmos dias do mês passado
  const monthUp = data.categories.month.filter(
    (r) =>
      r.prev !== null &&
      BigInt(r.cents) - BigInt(r.prev) >= 5000n &&
      BigInt(r.cents) * 5n > BigInt(r.prev) * 6n,
  );
  if (monthUp.length > 0) {
    const topUp = monthUp.slice(0, 3);
    const totalUp = sumBig(
      topUp.map((r) => BigInt(r.cents) - BigInt(r.prev ?? "0")),
    );
    const names = topUp.map((r) => r.name).join(", ");
    discoveries.push({
      id: "month_up",
      group: "attention",
      tone: "warn",
      icon: "up",
      eyebrow: "Subiu neste mês",
      title: `${names} ${topUp.length > 1 ? "estão" : "está"} ${money(totalUp)} acima dos mesmos dias do mês passado.`,
      detail: "Comparação justa usando exatamente a mesma altura do mês anterior.",
      metric: `+${money(totalUp)}`,
      evidence: topUp.map((r) => ({
        label: r.name,
        value: `+${money(BigInt(r.cents) - BigInt(r.prev ?? "0"))}`,
        sub: `${money(BigInt(r.prev ?? "0"))} → ${money(BigInt(r.cents))}`,
      })),
      targetView: "where",
      targetLabel: "Abrir categorias",
      juditePrompt: `Neste mês, ${names} está ${money(totalUp)} acima dos mesmos dias do mês passado. Quais compras explicam essa alta?`,
    });
  }

  // 5. Categorias que caíram neste mês vs mesmos dias do mês passado (reforço positivo)
  const monthDown = data.categories.month
    .filter(
      (r) =>
        r.prev !== null &&
        BigInt(r.prev) - BigInt(r.cents) >= 5000n &&
        BigInt(r.cents) * 5n < BigInt(r.prev) * 4n,
    )
    .sort((a, b) => {
      const da = BigInt(a.prev!) - BigInt(a.cents);
      const db = BigInt(b.prev!) - BigInt(b.cents);
      return db > da ? 1 : db < da ? -1 : 0;
    });
  if (monthDown.length > 0) {
    const topDown = monthDown.slice(0, 3);
    const saved = sumBig(
      topDown.map((r) => BigInt(r.prev!) - BigInt(r.cents)),
    );
    const names = topDown.map((r) => r.name).join(", ");
    discoveries.push({
      id: "month_down",
      group: "positive",
      tone: "ok",
      icon: "check",
      eyebrow: "Fôlego no mês",
      title: `Você reduziu ${money(saved)} em ${names} frente ao mesmo período anterior.`,
      detail: "Boa evolução: manter essa diferença até o fim do mês reforça sua sobra.",
      metric: `-${money(saved)}`,
      evidence: topDown.map((r) => ({
        label: r.name,
        value: `-${money(BigInt(r.prev!) - BigInt(r.cents))}`,
        sub: `${money(BigInt(r.prev!))} → ${money(BigInt(r.cents))}`,
      })),
      targetView: "where",
      targetLabel: "Ver categorias",
      juditePrompt: `Conseguimos reduzir ${money(saved)} em ${names} neste mês. Como manter esse bom hábito nos próximos meses?`,
    });
  }

  // 6. Padrão de dias da semana / fim de semana (dia a dia, sem contas fixas nem picos isolados)
  const weekday = buildWeekdayProfile(data);
  const weekendHeavy =
    weekday.weekdayTypicalCents > 0n &&
    weekday.weekendTypicalCents - weekday.weekdayTypicalCents >= 3000n &&
    weekday.weekendTypicalCents * 100n >= weekday.weekdayTypicalCents * 135n;
  if (weekendHeavy || weekday.heaviestWeekday !== null) {
    const ratio =
      weekday.weekdayTypicalCents > 0n
        ? (
            Number(weekday.weekendTypicalCents) /
            Number(weekday.weekdayTypicalCents)
          ).toFixed(1)
        : null;
    discoveries.push({
      id: "weekday",
      group: "attention",
      tone: "neutral",
      icon: "calendar",
      eyebrow: "Ritmo da semana",
      title: weekendHeavy
        ? `Fins de semana costumam custar ${ratio}x mais por dia do que dias úteis.`
        : `Os dias típicos de ${weekday.heaviestWeekday!.label.toLowerCase()} pesam mais no dia a dia (${money(weekday.heaviestWeekday!.typicalCents)}/dia).`,
      detail: `Análise dos últimos ${weekday.windowDays} dias só no dia a dia (sem contas fixas nem picos isolados). No mês atual, você teve ${weekday.zeroSpendDays} ${weekday.zeroSpendDays === 1 ? "dia sem gastar" : "dias sem gastar"} em ${weekday.elapsedDays} dias.`,
      metric: weekday.heaviestWeekday
        ? `${weekday.heaviestWeekday.shortLabel}: ${money(weekday.heaviestWeekday.typicalCents)}/dia`
        : ratio
          ? `FDS ${ratio}x maior`
          : undefined,
      evidence: [
        {
          label: "Dia típico no fim de semana",
          value: `${money(weekday.weekendTypicalCents)}/dia`,
        },
        {
          label: "Dia típico útil",
          value: `${money(weekday.weekdayTypicalCents)}/dia`,
        },
        {
          label: "Base analisada",
          value: `últimos ${weekday.windowDays} dias`,
          sub: "sem contas fixas nem picos isolados",
        },
        {
          label: "Dias sem gastar no mês",
          value: `${weekday.zeroSpendDays} de ${weekday.elapsedDays}`,
        },
      ],
      targetView: "rhythm",
      targetLabel: "Abrir calendário de gastos",
      juditePrompt:
        "Nossos gastos do dia a dia estão concentrados em certos dias da semana ou no fim de semana. Que estratégias simples ajudam a equilibrar esses dias?",
    });
  }

  // 7. Margem ajustável no dia a dia
  const fixedCents = BigInt(data.fixed.fixed);
  const everydayCents = BigInt(data.fixed.everyday);
  const totalFixedSplit =
    (fixedCents > 0n ? fixedCents : 0n) +
    (everydayCents > 0n ? everydayCents : 0n);
  if (everydayCents >= 50000n && totalFixedSplit > 0n) {
    const everydayPct = Number((everydayCents * 100n) / totalFixedSplit);
    const tenPct = everydayCents / 10n;
    discoveries.push({
      id: "fixed_room",
      group: "savings",
      tone: "ok",
      icon: "layers",
      eyebrow: "Onde dá pra mexer",
      title: `${everydayPct}% do que saiu até agora (${money(everydayCents)}) foi no dia a dia.`,
      detail:
        "Contas fixas levam tempo para renegociar; o dia a dia responde rápido a pequenos ajustes de rotina.",
      metric: `-${money(tenPct)}/mês`,
      savingsMonthlyCents: tenPct,
      savingsHint: `Um corte leve de 10% no dia a dia gera ${money(tenPct)}/mês (${money(tenPct * 12n)}/ano).`,
      evidence: [
        {
          label: "Dia a dia",
          value: money(everydayCents),
          sub: `${everydayPct}% das saídas do mês`,
        },
        {
          label: "Contas fixas",
          value: money(fixedCents > 0n ? fixedCents : 0n),
          sub: `${100 - everydayPct}% das saídas do mês`,
        },
        { label: "Ajuste de 10%", value: `${money(tenPct)}/mês` },
      ],
      targetView: "where",
      targetLabel: "Ver fixo x dia a dia",
      juditePrompt: `Hoje ${everydayPct}% dos nossos gastos do mês são do dia a dia (${money(everydayCents)}). Onde um ajuste de 10% seria menos sentido?`,
    });
  }

  // 8. Consistência dos últimos meses fechados
  const flow6 = buildFlowMonths(data, "sem");
  if (flow6.closedCount >= 3) {
    const mostlyNegative = flow6.negativeCount >= 2;
    discoveries.push({
      id: "consistency",
      group: mostlyNegative ? "attention" : "positive",
      tone: mostlyNegative ? "danger" : "ok",
      icon: mostlyNegative ? "alert" : "shield",
      eyebrow: "Consistência",
      title: mostlyNegative
        ? `Em ${flow6.negativeCount} dos últimos ${flow6.closedCount} meses fechados, saiu mais do que entrou.`
        : `Você fechou no positivo em ${flow6.positiveCount} de ${flow6.closedCount} meses recentes.`,
      detail: flow6.bestMonth
        ? `Melhor mês: ${flow6.bestMonth.short} com sobra de ${money(flow6.bestMonth.keptCents)}.`
        : "Acompanhar os fechamentos ajuda a antecipar meses mais apertados.",
      metric: `${flow6.positiveCount}/${flow6.closedCount} no verde`,
      evidence: flow6.rows
        .filter((r) => !r.isCurrent && (r.inCents > 0n || r.outCents > 0n))
        .slice(-4)
        .map((r) => ({
          label: r.short,
          value:
            r.keptCents >= 0n
              ? `+${money(r.keptCents)}`
              : `-${money(-r.keptCents)}`,
          sub: `entrou ${money(r.inCents)} · saiu ${money(r.outCents)}`,
        })),
      targetView: "flow",
      targetLabel: "Comparar meses",
      juditePrompt:
        "Olhando nossos últimos meses fechados, o que diferenciou os meses em que sobrou dinheiro daqueles em que apertou?",
    });
  }

  // 9. Gastos ainda sem categoria
  const uncategorized = data.categories.month.find(
    (c) => c.name === NO_CATEGORY,
  );
  const monthTotal = sumBig(data.categories.month.map((c) => BigInt(c.cents)));
  if (
    uncategorized &&
    BigInt(uncategorized.cents) >= 10000n &&
    monthTotal > 0n &&
    (BigInt(uncategorized.cents) * 100n) / monthTotal >= 5n
  ) {
    const uncCents = BigInt(uncategorized.cents);
    const uncPct = Number((uncCents * 100n) / monthTotal);
    discoveries.push({
      id: "uncategorized",
      group: "attention",
      tone: "neutral",
      icon: "edit",
      eyebrow: "Qualidade dos dados",
      title: `${money(uncCents)} (${uncPct}% do mês) ainda estão sem categoria.`,
      detail:
        "Classificar esses lançamentos no Extrato deixa seus alertas de hábitos muito mais precisos.",
      metric: `${uncPct}% sem tag`,
      evidence: [
        { label: "Sem categoria no mês", value: money(uncCents) },
        { label: "Total do mês até agora", value: money(monthTotal) },
      ],
      juditePrompt:
        "Temos gastos sem categoria neste mês. Como organizar melhor as categorias para acompanhar nossos hábitos?",
    });
  }

  return discoveries;
}

export type HabitLever = {
  id: string;
  label: string;
  kind: "everyday" | "place" | "category";
  monthlyCents: bigint;
  sub: string;
};

/**
 * Alavancas concretas para o simulador rápido de economia ("Se eu ajustar X%").
 */
export function buildHabitLevers(data: InsightsWire): HabitLever[] {
  const levers: HabitLever[] = [];
  const everyday = BigInt(data.fixed.everyday);
  if (everyday > 0n) {
    levers.push({
      id: "everyday",
      label: "Dia a dia do mês",
      kind: "everyday",
      monthlyCents: everyday,
      sub: "gastos variáveis deste mês",
    });
  }

  const small = buildSmallFrequentPlaces(data.places.quarter, 3);
  const placeSource =
    small.places.length > 0
      ? small.places.slice(0, 3)
      : data.places.quarter.slice(0, 3);
  for (const p of placeSource) {
    const monthly = BigInt(p.total) / 3n;
    if (monthly <= 0n) continue;
    levers.push({
      id: `place:${p.merchant}`,
      label: p.label,
      kind: "place",
      monthlyCents: monthly,
      sub: `${p.visits}x nos últimos 3 meses`,
    });
  }

  const topCats = data.categories.quarter
    .filter((c) => c.name !== NO_CATEGORY && BigInt(c.cents) > 0n)
    .slice(0, 3);
  for (const c of topCats) {
    const monthly = BigInt(c.cents) / 3n;
    if (monthly <= 0n) continue;
    levers.push({
      id: `cat:${c.name}`,
      label: c.name,
      kind: "category",
      monthlyCents: monthly,
      sub: "média mensal (3 meses)",
    });
  }

  return levers;
}
