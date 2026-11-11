import { shiftMonth } from "./card-cycle.ts";

// F0c do Copiloto (parte 2): detecta gastos RECORRENTES a partir do histórico e
// projeta uma ocorrência por mês do horizonte — a entrada que o motor usa para
// prever saídas de caixa futuras de contas que se repetem (assinatura,
// mensalidade). Função PURA: sem I/O, sem banco, não muta a entrada e é
// determinística (resultado ordenado por key).

export type Spend = {
  // id do cartão ou 'cash' para gastos fora de cartão.
  scope: string;
  merchant: string;
  // YYYY-MM do gasto.
  month: string;
  day: number;
  // valor POSITIVO em centavos.
  cents: bigint;
  // categoria essencial ou fixa: só gasto de categoria recorrente vira
  // previsão (gasto discricionário nunca).
  recurringCategory: boolean;
};

export type RecurrenceInput = {
  currentMonth: string;
  horizonMonths: string[];
  // scope|merchant -> decisão do usuário sobre a recorrência.
  decisions: Map<string, "confirm" | "dismiss">;
  // opcional; ignorado se não usado pelo chamador.
  plannedCategoryMonths?: Set<string>;
};

export type RecurrenceProjection = {
  key: string;
  scope: string;
  merchant: string;
  month: string;
  day: number;
  // nom = valor nominal esperado (conservador para baixo: mediana/média).
  nom: bigint;
  // cons = valor conservador (maior gasto mensal observado).
  cons: bigint;
  quality: "structural" | "estimated";
};

// Os 3 meses completos anteriores a currentMonth. Candidato precisa aparecer em
// >= 2 deles. A janela é fixa (3 meses) para não deixar um gasto antigo e
// isolado virar previsão.
function previousMonths(currentMonth: string): string[] {
  return [3, 2, 1].map((back) => shiftMonth(currentMonth, -back));
}

function decisionKey(scope: string, merchant: string): string {
  return `${scope}\u0000${merchant}`;
}

// nom = valor esperado. Com >= 3 meses, a mediana do total mensal (resistente a
// um mês atípico). Com exatamente 2 meses, a mediana degeneraria no menor
// valor; usamos a MÉDIA INTEIRA TRUNCADA dos 2 para não subestimar demais.
// cons = maior total mensal (pior caso para o caixa).
function nominalAndConservative(monthlyTotals: bigint[]): {
  nom: bigint;
  cons: bigint;
} {
  const sorted = [...monthlyTotals].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const cons = sorted[sorted.length - 1]!;
  let nom: bigint;
  if (sorted.length === 2) nom = (sorted[0]! + sorted[1]!) / 2n;
  else {
    const mid = Math.floor(sorted.length / 2);
    nom =
      sorted.length % 2 === 1
        ? sorted[mid]!
        : (sorted[mid - 1]! + sorted[mid]!) / 2n;
  }
  return { nom, cons };
}

// day = dia mais frequente entre as ocorrências; empate resolve para o MENOR
// dia (determinístico e conservador: cobra mais cedo no caixa).
function dominantDay(days: number[]): number {
  const freq = new Map<number, number>();
  for (const d of days) freq.set(d, (freq.get(d) ?? 0) + 1);
  let best = days[0]!;
  let bestCount = 0;
  for (const [day, count] of freq)
    if (count > bestCount || (count === bestCount && day < best)) {
      best = day;
      bestCount = count;
    }
  return best;
}

type Agg = {
  scope: string;
  merchant: string;
  recurringCategory: boolean;
  byMonth: Map<string, { total: bigint; days: number[] }>;
  occurredMonths: Set<string>;
};

// Agrupa por (scope, merchant), guardando por mês (da janela) o total e os
// dias, e à parte os meses em que o par já ocorreu (para não reprojetar o
// currentMonth quando o gasto já aconteceu nele).
function aggregate(history: Spend[], currentMonth: string): Agg[] {
  const windowSet = new Set(previousMonths(currentMonth));
  const aggs = new Map<string, Agg>();
  for (const s of history) {
    const ak = `${s.scope}\u0000${s.merchant}`;
    let agg = aggs.get(ak);
    if (!agg) {
      agg = {
        scope: s.scope,
        merchant: s.merchant,
        recurringCategory: false,
        byMonth: new Map(),
        occurredMonths: new Set(),
      };
      aggs.set(ak, agg);
    }
    agg.occurredMonths.add(s.month);
    // A janela de detecção é só os 3 meses anteriores; ocorrências fora dela
    // (ex. no currentMonth) contam apenas para occurredMonths.
    if (!windowSet.has(s.month)) continue;
    // recurringCategory é propriedade do par scope+merchant; se qualquer
    // ocorrência na janela marca recorrente, o par é recorrente.
    agg.recurringCategory = agg.recurringCategory || s.recurringCategory;
    const m = agg.byMonth.get(s.month);
    if (m) {
      m.total += s.cents;
      m.days.push(s.day);
    } else agg.byMonth.set(s.month, { total: s.cents, days: [s.day] });
  }
  return [...aggs.values()];
}

// Valor parecido: dentro de ±20% da referência (centavos, BigInt, sem float).
export function isSimilarAmount(amount: bigint, ref: bigint): boolean {
  const diff = amount > ref ? amount - ref : ref - amount;
  return diff * 100n <= ref * 20n;
}

export type MonthlyCandidate = {
  scope: string;
  merchant: string;
  nom: bigint;
  day: number;
  months: number;
  recurringCategory: boolean;
};

// Contas que se repetem pelo comportamento: um gasto por mês, em >= 2 dos 3
// meses da janela, com valor parecido (±20% da mediana). Só sugere: quem
// decide se é conta fixa é a pessoa (recurrence_decisions).
export function monthlyCandidates(
  history: Spend[],
  currentMonth: string,
): MonthlyCandidate[] {
  const out: MonthlyCandidate[] = [];
  for (const agg of aggregate(history, currentMonth)) {
    const months = [...agg.byMonth.values()];
    if (months.length < 2 || months.some((m) => m.days.length !== 1)) continue;
    const { nom } = nominalAndConservative(months.map((m) => m.total));
    if (!months.every((m) => isSimilarAmount(m.total, nom))) continue;
    out.push({
      scope: agg.scope,
      merchant: agg.merchant,
      nom,
      day: dominantDay(months.flatMap((m) => m.days)),
      months: months.length,
      recurringCategory: agg.recurringCategory,
    });
  }
  return out.sort((a, b) => (a.nom < b.nom ? 1 : a.nom > b.nom ? -1 : 0));
}

export function detectRecurrences(
  history: Spend[],
  i: RecurrenceInput,
): RecurrenceProjection[] {
  const out: RecurrenceProjection[] = [];
  for (const agg of aggregate(history, i.currentMonth)) {
    // Candidato: presente em >= 2 dos 3 meses da janela.
    if (agg.byMonth.size < 2) continue;
    const decision = i.decisions.get(decisionKey(agg.scope, agg.merchant));
    // dismiss: nunca gera previsão. confirm: a pessoa marcou como conta fixa,
    // vale mesmo sem categoria fixa/essencial. Sem decisão, só categoria
    // recorrente vira previsão.
    if (decision === "dismiss") continue;
    if (!agg.recurringCategory && decision !== "confirm") continue;

    const monthlyTotals = [...agg.byMonth.values()].map((v) => v.total);
    const { nom, cons } = nominalAndConservative(monthlyTotals);
    const allDays = [...agg.byMonth.values()].flatMap((v) => v.days);
    const day = dominantDay(allDays);
    const quality: "structural" | "estimated" =
      decision === "confirm" ? "structural" : "estimated";

    for (const month of i.horizonMonths) {
      // No currentMonth, só projeta se ainda não ocorreu nele (não há gasto
      // observado desse par naquele mês).
      if (month === i.currentMonth && agg.occurredMonths.has(month)) continue;
      out.push({
        key: `rec:${agg.scope}:${agg.merchant}:${month}`,
        scope: agg.scope,
        merchant: agg.merchant,
        month,
        day,
        nom,
        cons,
        quality,
      });
    }
  }

  out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return out;
}
