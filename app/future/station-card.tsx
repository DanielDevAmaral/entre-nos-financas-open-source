"use client";
import { useId, useState } from "react";
import { monthLong } from "../../src/domain/future-months.ts";
import { formatCents, maskMoney, toReais } from "../lib/cents.ts";
import { CalcList, Icon } from "../ds/index.ts";
import { Callout } from "../ds/callout.tsx";
import { Collapse } from "../ds/collapse.tsx";
import { cx } from "../ds/shared.ts";
import { useFutureContext } from "./future-context.tsx";
import { cashTimeline, milestonesByMonth, monthCalc } from "./view-model.ts";

const ahead = (n: number) => (n === 0 ? "este mês" : n === 1 ? "daqui a 1 mês" : `daqui a ${n} meses`);

/**
 * Descrição de um mês: marcos com o "por que nessa data", a conta linha a
 * linha e, se faltar dinheiro, um aviso. Compara a folga com o plano salvo
 * quando há rascunho. Só desenha; as contas vêm de monthCalc().
 */
export function StationCard({ index }: { index: number }) {
  const f = useFutureContext();
  const listId = useId();
  // A lista datada começa recolhida; a frase do ponto mais baixo fica à vista.
  const [listOpen, setListOpen] = useState(false);
  const result = f.draft;
  const input = f.draftInput;
  const row = result?.rows[index];
  if (!result || !input || !row) return null;
  const calc = monthCalc(input, result, index);
  const marks = milestonesByMonth(input, result, Math.min(f.months, result.rows.length)).get(index) ?? [];
  const baseRow = f.dirty ? f.base?.rows[index] : undefined;
  const paid = (input.paidFixed ?? []).filter((a) => a.month === row.month).flatMap((a) => a.items);
  const timeline = cashTimeline(row, f.hidden, paid);
  return (
    <div className={cx("ds-reset", "fut-station")}>
      <header className="fut-station-head">
        {/* A trilha já mostra o mês; o título fica para o leitor de tela. */}
        <h3 className="sr-only">{monthLong(row.month)}</h3>
        <p className="fut-station-ahead">{ahead(index)}</p>
      </header>
      {marks.length > 0 ? (
        <ul className="fut-station-marks">
          {marks.map((m) => (
            <li key={m.id} className="fut-station-mark" data-missed={m.missed || undefined}>
              <details>
                <summary>
                  <Icon name="flag" size={16} />
                  <span>{maskMoney(m.title, f.hidden)}</span>
                </summary>
                <ul className="fut-station-why">
                  {m.why.map((w) => (
                    <li key={w}>{maskMoney(w, f.hidden)}</li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      ) : null}
      <section className="fut-cash" aria-label="O mês dia a dia">
        {timeline.rows.length > 0 ? (
          <>
            <button
              type="button"
              className={cx("ds-reset", "fut-fold-head", "fut-cash-summary", timeline.negative && "is-negative")}
              aria-expanded={listOpen}
              aria-controls={listId}
              onClick={() => setListOpen((o) => !o)}
            >
              {timeline.negative ? <Icon name="alert" size={16} /> : null}
              <span className="fut-cash-summary-text">{timeline.summary}</span>
              <span className="fut-fold-icon" aria-hidden>
                <Icon name="down" size={16} />
              </span>
              <span className="sr-only">{listOpen ? "Recolher as contas por data" : "Ver as contas por data"}</span>
            </button>
            <Collapse id={listId} open={listOpen}>
              <ol className="ds-reset fut-cash-list">
                {timeline.rows.map((r) => (
                  <li key={r.key} className="fut-cash-row" data-tone={r.tone}>
                    <span className="fut-cash-date">{r.date}</span>
                    <span className="fut-cash-label">{r.label}</span>
                    <span className="fut-cash-amount">{r.amount}</span>
                    <span className="fut-cash-balance">{r.balance}</span>
                  </li>
                ))}
              </ol>
              {timeline.everyday ? <p className="fut-cash-note">{timeline.everyday}</p> : null}
            </Collapse>
          </>
        ) : (
          <p className={cx("fut-cash-summary", timeline.negative && "is-negative")}>
            {timeline.negative ? <Icon name="alert" size={16} /> : null}
            <span>{timeline.summary}</span>
          </p>
        )}
      </section>
      <CalcList
        lines={calc.lines}
        total={calc.total}
        hidden={f.hidden}
        compareTotal={baseRow ? toReais(baseRow.free) : undefined}
      />
      {row.free < 0n ? (
        <Callout tone="danger" icon={<Icon name="alert" size={18} />} title="O mês gasta mais do que entra">
          Faltam {formatCents(-row.free, f.hidden)} neste mês.{" "}
          {row.cash.closing >= 0n
            ? `Sai do que sobrou dos meses anteriores: a conta termina o mês com ${formatCents(row.cash.closing, f.hidden)}.`
            : `Nem o saldo em conta cobre: ele termina o mês em ${formatCents(row.cash.closing, f.hidden)}.`}
        </Callout>
      ) : null}
    </div>
  );
}
