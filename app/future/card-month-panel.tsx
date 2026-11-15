"use client";
import { AnimatedMoney, CalcList, ChangedText } from "../ds/index.ts";
import { cx } from "../ds/shared.ts";
import { toReais } from "../lib/cents.ts";
import { monthShort } from "../../src/domain/future-months.ts";
import { useFutureContext } from "./future-context.tsx";
import { billChange, cardMonthLines, cardShare } from "./view-model.ts";

/**
 * Detalhe da fatura de um mês: valor, variação sobre o mês anterior, os itens
 * (parcelas, recorrentes, estimativa) e quanto sobra para objetivos. Desenha o
 * rascunho; sem cartão não mostra nada. Não calcula: tudo vem de view-model.
 */
export function CardMonthPanel({ index }: { index: number }) {
  const f = useFutureContext();
  const result = f.draft;
  const row = result?.rows[index];
  if (!result || !row || !f.draftInput || f.draftInput.cards.length === 0) return null;
  const change = billChange(result, index, f.hidden);
  return (
    <aside className={cx("ds-reset", "fut-card-month-panel")} aria-live="polite">
      <h3 className="fut-card-month-title">
        Fatura de <ChangedText value={monthShort(row.month)} />
      </h3>
      <p className="fut-card-month-big">
        <AnimatedMoney value={toReais(row.card)} hidden={f.hidden} />
        {change ? <small>{change}</small> : null}
      </p>
      <CalcList lines={cardMonthLines(result, index)} hidden={f.hidden} />
      <p className="fut-card-month-share">{cardShare(result, index, f.hidden)}</p>
    </aside>
  );
}
