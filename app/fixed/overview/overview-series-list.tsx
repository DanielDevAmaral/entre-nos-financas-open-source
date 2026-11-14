"use client";
import { Row } from "../../ds/row";
import { money } from "../../lib/money.ts";
import { OverviewChips } from "./overview-chips";
import { seriesRow } from "./overview-model.ts";
import type { OverviewSeries } from "./overview-types.ts";

/** Contas que caem uma vez por período: mensais, anuais e as que só aparecem em outros meses. */
export function OverviewSeriesList({
  series,
  today,
  hidden,
}: {
  series: OverviewSeries[];
  today: string;
  hidden: boolean;
}) {
  return (
    <div className="ds-list">
      {series.map((s) => {
        const row = seriesRow(s, today, hidden);
        return (
          <Row
            key={row.id}
            bordered
            title={row.title}
            sub={row.sub}
            trail={money(row.cents, "BRL", hidden)}
          >
            <OverviewChips chips={row.chips} />
          </Row>
        );
      })}
    </div>
  );
}
