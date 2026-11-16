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
  // Versão da leitura do banco (linhas "bankpending:"), para registrá-la.
  bankVersion?: number;
  // Verdadeiro quando o lançamento é despesa ligada a uma conta fixa (série).
  fixed?: boolean;
};
/** Linha do banco conectado ainda não salva como lançamento (state.bankPending). */
export type BankPendingRow = {
  id: string;
  version: number;
  transaction_date: string;
  description: string;
  amount_cents: string;
  account_name: string;
  account_kind: string;
  group: string | null;
  autospend: boolean;
  scheduled: boolean;
  suggested_category: string;
};
/**
 * Movimento do banco na timeline. Nunca pede aprovação: o que o banco leu já
 * aconteceu e conta sozinho; a única ação é remover.
 *  - Repetição de um lançamento existente (duplicate/history) junta-se a ele e
 *    não aparece de novo: retorna null.
 *  - Transferência própria e aplicação/resgate são neutras.
 *  - Pagamento de fatura é neutro (a saída é a competência das compras).
 *  - Compra de cartão fica com kind=null: o gasto é somado pela fatura no
 *    servidor; aqui só aparece com o rótulo do cartão.
 *  - O resto conta pelo sinal: saída é gasto, crédito é entrada.
 */
export function bankMovement(r: BankPendingRow): Movement | null {
  if (r.group === "duplicate" || r.group === "history") return null;
  const card = r.account_kind === "card";
  const outflow = BigInt(r.amount_cents) < 0n;
  const kind = r.autospend
    ? "expense"
    : card
      ? null
      : r.group === "card"
        ? "card_payment"
        : r.group === "transfer"
          ? "transfer"
          : r.group === "investment"
            ? outflow
              ? "investment_buy"
              : "investment_sell"
            : outflow
              ? "expense"
              : "income";
  return {
    id: "bankpending:" + r.id,
    date: r.transaction_date,
    description: r.description,
    account: r.account_name,
    category:
      card || kind === "expense" || kind === "income"
        ? r.suggested_category
        : null,
    amount: r.amount_cents,
    kind,
    review: false,
    duplicate: false,
    source: "bank",
    cardLabel: card ? r.account_name : undefined,
    scheduled: r.scheduled,
    bankVersion: r.version,
  };
}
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
// Vale o movimento ligado a uma conta fixa (event.fixed, calculado no servidor).
function matches(row: Movement, filter: MovementFilter): boolean {
  if (filter === "all") return true;
  if (filter === "fixed") return row.fixed === true;
  return movementGroup(row) === filter;
}
export function visibleMovements(
  rows: Movement[],
  query: string,
  filter: MovementFilter,
  account: string,
) {
  const terms = normalized(query).split(/\s+/).filter(Boolean);
  return rows
    .filter((row) => {
      const text = normalized(
        [row.description, row.account, row.category ?? ""].join(" "),
      );
      return (
        (!account || row.account === account) &&
        matches(row, filter) &&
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
