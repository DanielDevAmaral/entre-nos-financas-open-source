// "Como chegamos nesse valor" (puro). Reparte o saldo do dia mais apertado
// (low.cons) nos mesmos fluxos que o motor usou, sem recalcular nada: saldo de
// hoje + entradas - contas - dia a dia - reserva até aquele dia. O que sobrar
// (ex.: ajuste do saldo desatualizado) vira uma linha própria, então a soma
// sempre fecha com o número mostrado.

type FlowLike = {
  key: string;
  direction: "in" | "out";
  cons: { date: string; cents: bigint };
};

export type Breakdown = {
  start: bigint;
  income: bigint;
  bills: bigint;
  everyday: bigint;
  reserve: bigint;
  adjust: bigint;
  margin: bigint;
  livre: bigint;
  lowDay: string;
};

type Part = "income" | "bills" | "everyday" | "reserve";

function partOf(flow: FlowLike): Part {
  if (flow.direction === "in") return "income";
  if (flow.key.startsWith("day:")) return "everyday";
  if (flow.key.startsWith("reserve:") || flow.key.startsWith("resdecl:"))
    return "reserve";
  return "bills";
}

export function breakdown(p: {
  today: string;
  sConf: bigint;
  flows: readonly FlowLike[];
  low: { day: string; cents: bigint };
  margin: bigint;
}): Breakdown {
  const sums: Record<Part, bigint> = {
    income: 0n,
    bills: 0n,
    everyday: 0n,
    reserve: 0n,
  };
  for (const flow of p.flows) {
    // Mesma regra do motor: vencido cai em hoje.
    const day = flow.cons.date < p.today ? p.today : flow.cons.date;
    if (day > p.low.day) continue;
    sums[partOf(flow)] += flow.cons.cents;
  }
  const counted =
    p.sConf + sums.income - sums.bills - sums.everyday - sums.reserve;
  return {
    start: p.sConf,
    ...sums,
    adjust: p.low.cents - counted,
    margin: p.margin,
    livre: p.low.cents - p.margin,
    lowDay: p.low.day,
  };
}
