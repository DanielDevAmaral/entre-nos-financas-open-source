"use client";
// "Contas que se repetem": gastos que aparecem uma vez por mês com valor
// parecido. A pessoa marca, conta por conta, se é conta fixa. Sim = vira conta
// prevista na data dela (Mês e Copiloto) e sai do dia a dia. Não = segue no
// dia a dia. Sem marcar, vale a categoria (fixa ou variável).
import { Panel } from "./ds/panel.tsx";
import { useRecurring } from "./hooks/use-recurring.ts";
import { RecurringRow } from "./recurring-row.tsx";

export function RecurringPanel({
  reader,
  hidden = false,
  onChanged,
}: {
  reader: boolean;
  hidden?: boolean;
  onChanged?: () => void;
}) {
  const { items, error, decide } = useRecurring(onChanged);
  if (items === null && !error) return null;
  return (
    <Panel title="Contas que se repetem" meta={items ? `${items.length}` : undefined}>
      <p className="ds-caption">
        Gastos que aparecem uma vez por mês, com valor parecido. Marque os que são
        conta fixa: eles passam a entrar na data certa e saem do dia a dia.
      </p>
      {error && (
        <p className="cop-err" role="alert">
          {error}
        </p>
      )}
      {items && items.length === 0 && (
        <p className="ds-caption">Nada se repetiu todo mês nos últimos 3 meses.</p>
      )}
      {items?.map((item) => (
        <RecurringRow
          key={`${item.scope}:${item.merchant_key}`}
          item={item}
          reader={reader}
          hidden={hidden}
          decide={decide}
        />
      ))}
    </Panel>
  );
}
