"use client";
import { Button } from "../../button";
import { Row } from "../../ds/row";
import { money } from "../../lib/money.ts";
import { canConvert } from "./overview-form-model.ts";
import type { OverviewLegacy } from "./overview-types.ts";

/** Itens do jeito antigo, marcados como fixos mas que não se repetem sozinhos. */
export function OverviewLegacyList({
  legacy,
  hidden,
  onConvert,
}: {
  legacy: OverviewLegacy[];
  hidden: boolean;
  /** Sem a ação, a pessoa só acompanha. */
  onConvert: ((l: OverviewLegacy) => void) | null;
}) {
  return (
    <div className="ds-list">
      {legacy.map((l) => (
        <Row
          key={l.item_id}
          bordered
          title={l.label}
          sub={
            canConvert(l)
              ? "Veio da lista antiga · não se repete sozinho"
              : "Veio da lista antiga · defina um valor no Mês para transformar"
          }
          trail={money(l.planned_cents, "BRL", hidden)}
        >
          {onConvert && canConvert(l) && (
            <Button variant="text" onClick={() => onConvert(l)}>
              Transformar em conta fixa
            </Button>
          )}
        </Row>
      ))}
    </div>
  );
}
