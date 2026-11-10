import { economicEffect, type Kind } from "./finance.ts";

export type PlanGroup = "income" | "fixed" | "variable" | "saving";
// Categorias cuja despesa é, por natureza, recorrente e previsível todo mês
// (aluguel, mensalidade, apólice, plano...). Usadas para sugerir fixo/variável
// quando o item não foi classificado à mão. A classificação manual (cost_type)
// sempre tem precedência; isto é só o palpite automático.
const FIXED_CATEGORY = /^(moradia|educac|seguro|telefon|assinatura)/;
export function planGroup(item: {
  purpose: string;
  label: string;
  cost_type?: string | null;
  category_name?: string | null;
  category_fixed?: boolean | null;
}): PlanGroup {
  if (item.purpose === "income") return "income";
  if (item.purpose === "saving") return "saving";
  if (item.cost_type === "fixed" || item.cost_type === "variable")
    return item.cost_type;
  if (item.purpose !== "expense") return "variable";
  // A suggestion for the existing plan, never a change to its amounts or payment status.
  // A categoria MARCADA como fixa pelo usuário vence tudo abaixo. Depois vem a
  // lista de categorias fixas por natureza, e por fim o palpite por palavra.
  if (item.category_fixed) return "fixed";
  const category = (item.category_name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (category && FIXED_CATEGORY.test(category)) return "fixed";
  const label = item.label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /\b(aluguel|condominio|internet|energia|luz|agua|gas|telefone|celular|seguro|escola|creche|mensalidade|financiamento|prestacao|assinatura|netflix|spotify)\b/.test(
    label,
  )
    ? "fixed"
    : "variable";
}

export function categorySpending(
  events: {
    kind: Kind;
    amount_cents: string;
    category_id: string | null;
    category_name: string | null;
  }[],
) {
  const groups = new Map<string, { name: string; cents: bigint }>();
  for (const event of events) {
    const expense = economicEffect(
      event.kind,
      BigInt(event.amount_cents),
    ).expense;
    if (!expense) continue;
    const id = event.category_id ?? "uncategorized";
    const group = groups.get(id) ?? {
      name: event.category_name ?? "Sem categoria",
      cents: 0n,
    };
    group.cents += expense;
    groups.set(id, group);
  }
  const rows = [...groups.entries()].map(([id, group]) => ({ id, ...group }));
  const slices = rows
    .filter((row) => row.cents > 0n)
    .sort((a, b) =>
      a.cents > b.cents
        ? -1
        : a.cents < b.cents
          ? 1
          : a.name.localeCompare(b.name),
    );
  const adjustments = rows.filter((row) => row.cents < 0n);
  const total = slices.reduce((sum, row) => sum + row.cents, 0n);
  return { slices, adjustments, total };
}
