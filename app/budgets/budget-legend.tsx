"use client";

const ITEMS = [
  ["is-spent", "Já gastou"],
  ["is-planned", "Ainda vai pagar"],
  ["is-free", "Sobra no teto"],
  ["is-over", "Acima do teto"],
] as const;

export function BudgetLegend() {
  return (
    <ul className="budget-legend" aria-label="Como ler as barras">
      {ITEMS.map(([kind, label]) => (
        <li key={kind}>
          <span className={"budget-sw " + kind} />
          {label}
        </li>
      ))}
    </ul>
  );
}
