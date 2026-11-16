"use client";
import { Button } from "../../button";
import { Row } from "../../ds/row";
import { money } from "../../lib/money.ts";
import { OverviewChips } from "./overview-chips";
import { isEditable, seriesRow } from "./overview-model.ts";
import type { OverviewSeries } from "./overview-types.ts";

/**
 * Contas que caem uma vez por período: mensais, anuais e as que só aparecem em
 * outros meses. "Editar" abre o menu da conta pela ocorrência deste mês, então
 * só aparece quando ela existe aqui.
 */
export function OverviewSeriesList({
  series,
  today,
  hidden,
  editable,
  onEdit,
}: {
  series: OverviewSeries[];
  today: string;
  hidden: boolean;
  editable: ReadonlySet<string>;
  onEdit: ((itemId: string) => void) | null;
}) {
  return (
    <div className="ds-list">
      {series.map((s) => {
        const row = seriesRow(s, today, hidden);
        const target = s.occurrences.find((o) => isEditable(o, editable));
        return (
          <Row
            key={row.id}
            bordered
            title={row.title}
            sub={row.sub}
            trail={money(row.cents, "BRL", hidden)}
          >
            <OverviewChips chips={row.chips} />
            {onEdit && target && (
              <Button variant="text" onClick={() => onEdit(target.item_id)}>
                Editar
              </Button>
            )}
          </Row>
        );
      })}
    </div>
  );
}
