"use client";
import type { Money } from "./budget-view-model.ts";

/** Os dois totais do mês lado a lado, com a mesma cor da barra do teto. */
export function OutflowTotals({
  totals,
  fmt,
}: {
  totals: { spent: bigint; open: bigint };
  fmt: Money;
}) {
  return (
    <dl className="outflow-totals">
      <div>
        <dt>
          <span className="budget-sw is-spent" aria-hidden="true" />
          Já gastou
        </dt>
        <dd>{fmt(totals.spent)}</dd>
      </div>
      <div>
        <dt>
          <span className="budget-sw is-planned" aria-hidden="true" />
          Ainda vai pagar
        </dt>
        <dd>{fmt(totals.open)}</dd>
      </div>
    </dl>
  );
}
