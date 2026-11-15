"use client";
import { monthLong } from "../../src/domain/future-months.ts";
import { formatCents, maskMoney, toReais } from "../lib/cents.ts";
import { CalcList, Icon } from "../ds/index.ts";
import { Callout } from "../ds/callout.tsx";
import { cx } from "../ds/shared.ts";
import { useFutureContext } from "./future-context.tsx";
import { milestonesByMonth, monthCalc } from "./view-model.ts";

const ahead = (n: number) => (n === 0 ? "este mês" : n === 1 ? "daqui a 1 mês" : `daqui a ${n} meses`);

/**
 * Descrição de um mês: marcos com o "por que nessa data", a conta linha a
 * linha e, se faltar dinheiro, um aviso. Compara a folga com o plano salvo
 * quando há rascunho. Só desenha; as contas vêm de monthCalc().
 */
export function StationCard({ index }: { index: number }) {
  const f = useFutureContext();
  const result = f.draft;
  const input = f.draftInput;
  const row = result?.rows[index];
  if (!result || !input || !row) return null;
  const calc = monthCalc(input, result, index);
  const marks = milestonesByMonth(input, result, Math.min(f.months, result.rows.length)).get(index) ?? [];
  const baseRow = f.dirty ? f.base?.rows[index] : undefined;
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
      <CalcList
        lines={calc.lines}
        total={calc.total}
        hidden={f.hidden}
        compareTotal={baseRow ? toReais(baseRow.free) : undefined}
      />
      {row.free < 0n ? (
        <Callout tone="danger" icon={<Icon name="alert" size={18} />} title="Mês no vermelho">
          Faltam {formatCents(-row.free, f.hidden)} neste mês.{" "}
          {row.bank >= 0n
            ? `Sai do saldo em conta, que termina o mês em ${formatCents(row.bank, f.hidden)}.`
            : `Nem o saldo em conta cobre: ele termina o mês em ${formatCents(row.bank, f.hidden)}.`}
        </Callout>
      ) : null}
    </div>
  );
}
