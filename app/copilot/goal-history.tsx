"use client";
// Movimentos do objetivo agrupados por mês, dentro de uma Disclosure.
import { Disclosure } from "../ds/disclosure.tsx";
import { RowList } from "../ds/row-list.tsx";
import { ddmm, monthLabel } from "../month/format.ts";
import { history, signed, type Goal } from "./model.ts";
import { signedMoney, type Money } from "./money.ts";

export function GoalHistory({ goal, money }: { goal: Goal; money: Money }) {
  if (!goal.movements.length) return null;
  return (
    <Disclosure summary="Ver movimentos">
      {history(goal).map((group) => (
        <div key={group.month}>
          <div className="ds-stat-expand-h">
            <span>{monthLabel(group.month)}</span>
            <span className="ds-panel-meta">
              {signedMoney(money, group.total)} no mês
            </span>
          </div>
          <RowList
            bordered={false}
            rows={group.rows.map((m) => {
              const tone = m.verified ? "ok" : "accent";
              return {
                icon: m.kind === "deposit" ? "↑" : "↓",
                tone,
                title: m.kind === "deposit" ? "Guardado" : "Retirada",
                sub: `${ddmm(m.date)} · ${m.verified ? "confirmado no extrato" : "informado por você, aguardando o extrato"}`,
                trail: { value: signedMoney(money, signed(m)), tone },
              };
            })}
          />
        </div>
      ))}
    </Disclosure>
  );
}
