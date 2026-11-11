import { economicEffect, type Kind } from "./finance.ts";

export type Movement = {
  id: string;
  date: string;
  description: string;
  account: string;
  category: string | null;
  amount: string;
  kind: string | null;
  review: boolean;
  duplicate: boolean;
  // Fonte da linha a conferir: "import" (staged_transactions) ou "bank"
  // (bank_transactions, leitura do banco conectado). Ausente em lançamentos
  // confirmados. "blocked" marca um pendente do banco que o fluxo ainda não
  // deixa registrar (provisório/alterado/sumido).
  source?: "import" | "bank";
  blocked?: boolean;
  // Nome do cartão quando a linha é uma compra de cartão de crédito; a timeline
  // mostra como um rótulo pequeno (ex.: "· PERSONNALITE BLACK"). A compra
  // aparece na data da compra; o impacto no orçamento é no vencimento da fatura
  // (calculado no servidor), não aqui.
  cardLabel?: string;
  // Verdadeiro quando é um PIX/transferência agendado (saída futura ainda não
  // debitada pelo banco). A linha já conta como gasto do mês (somado no
  // servidor) e não pede aprovação; a timeline mostra o selo "Agendado".
  scheduled?: boolean;
};
export type MovementFilter =
  "all" | "income" | "expense" | "transfer" | "card" | "review" | "fixed";
export function movementGroup(row: Movement): MovementFilter {
  if (row.review) return "review";
  if (["income", "yield"].includes(row.kind ?? "")) return "income";
  if (["expense", "fee", "refund"].includes(row.kind ?? "")) return "expense";
  if (["transfer", "fx"].includes(row.kind ?? "")) return "transfer";
  if (["card_purchase", "card_payment"].includes(row.kind ?? "")) return "card";
  // Compra de cartão pendente de pagamento entra com kind=null (fora dos
  // totais), mas carrega o rótulo do cartão: classifica pelo cardLabel para
  // aparecer no filtro "Cartão", não em "all".
  if (row.cardLabel) return "card";
  return "all";
}
const normalized = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
// "fixed" não é um grupo: atravessa os outros (um gasto fixo também é gasto).
// Vale o movimento cuja categoria está marcada como fixa.
function matches(
  row: Movement,
  filter: MovementFilter,
  fixedCategories: ReadonlySet<string>,
): boolean {
  if (filter === "all") return true;
  if (filter === "fixed")
    return row.category !== null && fixedCategories.has(row.category);
  return movementGroup(row) === filter;
}
export function visibleMovements(
  rows: Movement[],
  query: string,
  filter: MovementFilter,
  account: string,
  fixedCategories: ReadonlySet<string> = new Set(),
) {
  const terms = normalized(query).split(/\s+/).filter(Boolean);
  return rows
    .filter((row) => {
      const text = normalized(
        [row.description, row.account, row.category ?? ""].join(" "),
      );
      return (
        (!account || row.account === account) &&
        matches(row, filter, fixedCategories) &&
        terms.every((term) => text.includes(term))
      );
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
export function movementTotals(rows: Movement[]) {
  let income = 0n,
    expense = 0n,
    review = 0,
    transfers = 0;
  for (const row of rows) {
    if (row.review) {
      review++;
      continue;
    }
    if (["transfer", "fx"].includes(row.kind ?? "")) transfers++;
    const effect = economicEffect(row.kind as Kind, BigInt(row.amount));
    income += effect.income;
    expense += effect.expense;
  }
  return {
    income: income.toString(),
    expense: expense.toString(),
    review,
    transfers,
  };
}
