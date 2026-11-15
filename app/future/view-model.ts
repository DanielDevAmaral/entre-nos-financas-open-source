import {
  monthLong,
  monthShort,
  type DiffItem,
  type FutureInput,
  type FutureResult,
  type Milestone,
} from "../../src/domain/future-months.ts";
import { formatCents, formatReais, formatSignedReais, toReais } from "../lib/cents.ts";
import type { BarLayer, CalcLine, DiffRow, Lane, RailItem } from "../ds/types.ts";
import { cardLayerColor, goalColor } from "./colors.ts";

// Modelos de visualização do Futuro: toda a conta que os componentes precisam,
// pura e testada. Os componentes só chamam estas funções e desenham.

const sumBy = <T>(list: readonly T[], pick: (t: T) => bigint) => list.reduce((s, x) => s + pick(x), 0n);

/** Plano vigente de um objetivo no mês (o último plano com mês <= month; 0 se não há). */
function plannedAt(plans: readonly { month: string; planned: bigint }[], month: string): bigint {
  let best: { month: string; planned: bigint } | null = null;
  for (const p of plans) if (p.month <= month && (!best || p.month > best.month)) best = p;
  return best?.planned ?? 0n;
}

/** Trilhos dos objetivos ativos, na ordem de prioridade. */
export function goalLanes(input: FutureInput, result: FutureResult, months: number, hidden = false): Lane[] {
  const goals = input.goals
    .filter((g) => g.status === "active")
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  return goals.map((g, position) => {
    const at = result.reach[g.id] ?? null;
    const idx = at === null ? -1 : result.rows.findIndex((r) => r.month === at);
    const end = idx >= 0 && idx < months ? idx : null;
    const endLabel =
      g.target === 0n
        ? "sem meta"
        : end === null
          ? "não completa no horizonte"
          : `${formatCents(g.target, hidden)} em ${monthShort(result.rows[end].month)}`;
    return { key: g.id, label: g.name, color: goalColor(position), end, endLabel };
  });
}

/** Marcos agrupados por índice de mês (só os que caem dentro do horizonte). */
export function milestonesByMonth(
  _input: FutureInput,
  result: FutureResult,
  months: number,
): Map<number, Milestone[]> {
  const out = new Map<number, Milestone[]>();
  const rows = result.rows.slice(0, months);
  for (const m of result.milestones) {
    const i = rows.findIndex((r) => r.month === m.month);
    if (i < 0) continue;
    out.set(i, [...(out.get(i) ?? []), m]);
  }
  return out;
}

/** Itens da trilha de meses, com quantos marcos cada mês tem. */
export function railItems(input: FutureInput, result: FutureResult, months: number, hidden = false): RailItem[] {
  const marks = milestonesByMonth(input, result, months);
  return result.rows.slice(0, months).map((row, i) => {
    const list = marks.get(i) ?? [];
    return {
      key: row.month,
      label: monthShort(row.month),
      caption: `${formatCents(row.free, hidden)} de folga`,
      marks: list.length,
      tone: row.free < 0n ? "danger" : list.some((m) => m.kind === "goal-reached") ? "ok" : undefined,
    };
  });
}

/**
 * A conta do mês. O motor calcula free = (entrada − fixas − dia a dia) − fatura − imprevistos − aportes;
 * "dia a dia" não vem separado na linha, então sai de entrada − fixas − preCard (exato). A soma é
 * conferida em centavos; só depois os valores viram reais para exibir.
 */
export function monthCalc(
  input: FutureInput,
  result: FutureResult,
  index: number,
): { lines: CalcLine[]; total: { label: string; value: number } } {
  const row = result.rows[index];
  if (!row) throw new RangeError(`Mês ${index} fora da projeção.`);
  const income = sumBy(input.income.filter((a) => a.month === row.month), (a) => a.cents);
  const fixed = sumBy(input.fixed.filter((a) => a.month === row.month), (a) => a.cents);
  const everyday = income - fixed - row.preCard;
  const names = new Map(input.goals.map((g) => [g.id, g.name]));
  const goals = Object.entries(row.goalIn).filter(([, c]) => c > 0n);

  const lines: CalcLine[] = [
    { key: "income", label: "Entrada", value: toReais(income), op: "+" },
    { key: "fixed", label: "Contas fixas", value: -toReais(fixed), op: "−" },
  ];
  if (everyday > 0n)
    lines.push({ key: "everyday", label: "Dia a dia fora do cartão", value: -toReais(everyday), op: "−", estimate: true });
  lines.push({ key: "card", label: "Fatura do cartão", value: -toReais(row.card), op: "−" });
  if (row.shocks > 0n) lines.push({ key: "shocks", label: "Imprevistos", value: -toReais(row.shocks), op: "−" });
  for (const [id, cents] of goals)
    lines.push({ key: `goal:${id}`, label: `Para ${names.get(id) ?? "objetivo"}`, value: -toReais(cents), op: "−" });

  const sum = income - fixed - everyday - row.card - row.shocks - goals.reduce((s, [, c]) => s + c, 0n);
  if (sum !== row.free)
    throw new Error(
      `A conta de ${row.month} não fecha: linhas somam ${sum} centavos e a folga é ${row.free} (diferença de ${row.free - sum}).`,
    );
  return { lines, total: { label: "Folga do mês", value: toReais(row.free) } };
}

/** Camadas e valores do gráfico da fatura, somando todos os cartões. */
export function cardBars(
  _input: FutureInput,
  result: FutureResult,
  months: number,
  hidden = false,
): {
  columns: string[];
  columnLabels: string[];
  layers: BarLayer[];
  values: number[][];
  footnotes: (string | null)[];
} {
  const rows = result.rows.slice(0, months);
  // Uma camada por tipo; uma por parcela (série pela chave).
  const layerKeys: string[] = [];
  const labels = new Map<string, string>();
  const kinds = new Map<string, "recorrente" | "estimado" | "parcela" | "fatura">();
  const note = (key: string, label: string, kind: "recorrente" | "estimado" | "parcela" | "fatura") => {
    if (!labels.has(key)) {
      labels.set(key, label);
      kinds.set(key, kind);
      layerKeys.push(key);
    }
  };
  const layerOf = (p: { key: string; label: string; kind: "recorrente" | "estimado" | "parcela" | "fatura" }) => {
    if (p.kind === "parcela") {
      note(`parcela:${p.key}`, p.label, "parcela");
      return `parcela:${p.key}`;
    }
    const names = {
      recorrente: "Recorrentes",
      estimado: "Dia a dia (média)",
      fatura: "Fatura já fechada",
    } as const;
    note(p.kind, names[p.kind], p.kind);
    return p.kind;
  };
  const cents = rows.map(() => new Map<string, bigint>());
  rows.forEach((row, i) => {
    for (const c of row.cardParts)
      for (const p of c.parts) {
        // "Já pago nesta fatura" é negativo: uma barra não desce abaixo de zero.
        if (p.cents <= 0n) continue;
        const k = layerOf(p);
        cents[i].set(k, (cents[i].get(k) ?? 0n) + p.cents);
      }
  });
  const order = { recorrente: 0, estimado: 1, parcela: 2, fatura: 3 } as const;
  const sorted = [...layerKeys].sort((a, b) => order[kinds.get(a)!] - order[kinds.get(b)!]);
  let parcelaIndex = 0;
  const layers: BarLayer[] = sorted.map((k) => {
    const kind = kinds.get(k)!;
    return {
      key: k,
      label: labels.get(k)!,
      color: cardLayerColor(kind, kind === "parcela" ? parcelaIndex++ : 0),
      ...(kind === "estimado" ? { estimate: true } : {}),
    };
  });
  const values = rows.map((_, i) => sorted.map((k) => toReais(cents[i].get(k) ?? 0n)));
  // Mês seguinte ao fim de parcelas: quanto a fatura cai.
  const footnotes = rows.map((_, i) => {
    if (i === 0) return null;
    const prev = rows[i - 1];
    const freed = sumBy(
      prev.cardParts.flatMap((c) => c.parts).filter((p) => p.kind === "parcela" && p.lastMonth === prev.month),
      (p) => p.cents,
    );
    return freed > 0n ? formatReais(-toReais(freed), hidden) : null;
  });
  return {
    columns: rows.map((r) => monthShort(r.month).slice(0, 3)),
    columnLabels: rows.map((r) => `${monthLong(r.month)}: fatura de ${formatCents(r.card, hidden)}`),
    layers,
    values,
    footnotes,
  };
}

/** Itens da fatura de um mês, prontos para CalcList. */
export function cardMonthLines(result: FutureResult, index: number): CalcLine[] {
  const row = result.rows[index];
  if (!row) return [];
  return row.cardParts.flatMap((c) =>
    c.parts.map((p): CalcLine => {
      const line: CalcLine = { key: `${c.card}:${p.key}`, label: p.label, value: toReais(p.cents) };
      if (p.kind === "parcela" && p.k !== undefined && p.n !== undefined && p.lastMonth)
        line.note = `parcela ${p.k}/${p.n} · última em ${monthShort(p.lastMonth)}`;
      if (p.kind === "estimado") {
        line.note = "estimativa pela média das últimas faturas";
        line.estimate = true;
      }
      return line;
    }),
  );
}

/** Frase de destaque do topo (a "manchete"). */
export function headline(
  input: FutureInput,
  result: FutureResult,
  months: number,
  hidden = false,
): { lead: string; detail: string } {
  const rows = result.rows.slice(0, months);
  const tight = rows.find((r) => r.free < 0n);
  if (tight)
    return {
      lead: `Em ${monthShort(tight.month)} falta ${formatCents(-tight.free, hidden)}.`,
      detail: "A diferença sai do saldo em conta. Veja o que dá para ajustar.",
    };

  // Objetivo que passa a completar dentro do horizonte: o mais cedo (empate: maior prioridade).
  const reached = input.goals
    .filter((g) => g.status === "active" && g.saved < g.target)
    .flatMap((g) => {
      const at = result.reach[g.id] ?? null;
      return at !== null && rows.some((r) => r.month === at) ? [{ g, at }] : [];
    })
    .sort((a, b) => a.at.localeCompare(b.at) || a.g.priority - b.g.priority)[0];
  if (reached) {
    const monthly = plannedAt(reached.g.plans, input.startMonth);
    return {
      lead: `${reached.g.name} completa em ${monthLong(reached.at)}.`,
      detail:
        monthly > 0n
          ? `Mantendo ${formatCents(monthly, hidden)}/mês, como no plano.`
          : "Sem aporte mensal, só com o que já está guardado.",
    };
  }
  return { lead: `Nenhum objetivo completa nos próximos ${months} meses.`, detail: result.viability.detail };
}

/** Diferenças do rascunho, prontas para DiffList. */
export function diffRows(diff: DiffItem[]): DiffRow[] {
  return diff.map((d) => ({
    key: d.id,
    label: d.label,
    before: d.before,
    after: d.after,
    sense: d.sense,
    ...(d.delta !== undefined ? { delta: d.delta } : {}),
  }));
}

// ------------------------------------------------------------------ fatura (T27)

/** Totais da fatura por mês do plano `base` onde diferem do rascunho; null onde são iguais (contorno de comparação). */
export function ghostTotals(base: FutureResult, draft: FutureResult, months: number): (number | null)[] {
  return draft.rows.slice(0, months).map((row, i) => {
    const before = base.rows[i];
    if (!before) return null;
    return toReais(before.card) === toReais(row.card) ? null : toReais(before.card);
  });
}

/** Resumo da fatura no horizonte: primeiro mês e, se cair, o menor valor e quando. */
export function cardSummary(
  result: FutureResult,
  months: number,
  hidden = false,
): { first: string; firstMonth: string; low: { value: string; month: string } | null } | null {
  const rows = result.rows.slice(0, months);
  if (rows.length === 0) return null;
  let lowAt = 0;
  rows.forEach((r, i) => {
    if (r.card < rows[lowAt].card) lowAt = i;
  });
  const low = rows[lowAt].card < rows[0].card ? rows[lowAt] : null;
  return {
    first: formatCents(rows[0].card, hidden),
    firstMonth: monthShort(rows[0].month),
    low: low ? { value: formatCents(low.card, hidden), month: monthShort(low.month) } : null,
  };
}

/** Variação da fatura sobre o mês anterior ("−R$ 570 sobre jan/27"); null no primeiro mês ou sem variação. */
export function billChange(result: FutureResult, index: number, hidden = false): string | null {
  const row = result.rows[index];
  const prev = result.rows[index - 1];
  if (!row || !prev) return null;
  const delta = toReais(row.card - prev.card);
  if (delta === 0) return null;
  return `${formatSignedReais(delta, hidden)} sobre ${monthShort(prev.month)}`;
}

/** Frase de quanto sobra depois das contas e quanto a fatura leva. */
export function cardShare(result: FutureResult, index: number, hidden = false): string {
  const row = result.rows[index];
  if (!row) return "";
  return `Depois de essenciais e contas fixas sobram ${formatCents(row.preCard, hidden)}. A fatura leva ${formatCents(row.card, hidden)}, ficam ${formatCents(row.budget, hidden)} para objetivos e folga.`;
}
