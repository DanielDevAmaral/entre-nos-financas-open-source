"use client";
import { BudgetBar } from "./budget-bar";
import {
  STATE_VIEW,
  verdictText,
  type BudgetCardModel,
  type Money,
} from "./budget-view-model.ts";

/** O teto de uma categoria: barra, números e frase de veredito. */
export function BudgetSummary({
  card,
  fmt,
}: {
  card: BudgetCardModel;
  fmt: Money;
}) {
  const view = STATE_VIEW[card.state];
  return (
    <>
      <BudgetBar card={card} fmt={fmt} />
      <div className="budget-nums">
        <span>
          Teto<b>{fmt(card.ceiling)}</b>
        </span>
        <span>
          Já gastou<b>{fmt(card.spent)}</b>
        </span>
        <span>
          Ainda vai pagar<b>{fmt(card.open)}</b>
        </span>
      </div>
      <p className="budget-verdict" data-tone={view.tone}>
        {verdictText(card, fmt)}
      </p>
    </>
  );
}
