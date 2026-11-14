"use client";
import { Fragment } from "react";
import { Button } from "../../button";
import { Disclosure } from "../../ds/disclosure";
import { Row } from "../../ds/row";
import { money } from "../../lib/money.ts";
import { OverviewChips } from "./overview-chips";
import { occurrenceTitle, occurrencesToggle } from "./overview-copy.ts";
import {
  frequentGroup,
  isEditable,
  occurrenceCents,
  occurrenceChips,
} from "./overview-model.ts";
import type { OverviewSeries } from "./overview-types.ts";

/**
 * Séries diárias e semanais: uma linha com o total do mês e, por baixo, cada
 * ocorrência. Editar só aparece para a ocorrência que o Mês também conhece.
 */
export function OverviewFrequentList({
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
        const group = frequentGroup(s, today);
        return (
          <Fragment key={group.id}>
            <Row
              bordered
              title={group.title}
              sub={group.sub}
              trail={money(group.totalCents, "BRL", hidden)}
            >
              <OverviewChips chips={group.chips} />
            </Row>
            <Disclosure summary={occurrencesToggle(group.occurrences.length)}>
              <div className="ds-list">
                {group.occurrences.map((o) => (
                  <Row
                    key={o.item_id}
                    bordered
                    title={occurrenceTitle(o.occurrence_date)}
                    trail={money(occurrenceCents(o), "BRL", hidden)}
                  >
                    <OverviewChips chips={occurrenceChips(o, hidden)} />
                    {onEdit && isEditable(o, editable) && (
                      <Button variant="text" onClick={() => onEdit(o.item_id)}>
                        Editar
                      </Button>
                    )}
                  </Row>
                ))}
              </div>
            </Disclosure>
          </Fragment>
        );
      })}
    </div>
  );
}
