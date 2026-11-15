"use client";
import { LaneTracks } from "../ds/index.ts";
import { cx } from "../ds/shared.ts";
import { useFutureContext } from "./future-context.tsx";
import { goalLanes } from "./view-model.ts";

/**
 * Um trilho por objetivo ativo, com a bandeira do mês em que completa e o
 * cursor no mês selecionado. Desenha o rascunho (ou o plano, se não há). Sem
 * objetivos, só avisa. Não calcula: os trilhos vêm de goalLanes().
 */
export function GoalLanes({ title = "Cada objetivo no tempo" }: { title?: string }) {
  const f = useFutureContext();
  const result = f.draft ?? f.base;
  const input = f.draftInput;
  if (!result || !input) return null;
  const columns = Math.min(f.months, result.rows.length);
  const lanes = goalLanes(input, result, columns, f.hidden);
  return (
    <section className={cx("ds-reset", "fut-goal-lanes")}>
      <h2 className="fut-goal-lanes-title">{title}</h2>
      {lanes.length === 0 ? (
        <p className="fut-goal-lanes-empty">Nenhum objetivo ativo ainda.</p>
      ) : (
        <LaneTracks label={title} lanes={lanes} columns={columns} selected={f.selected} onSelect={f.select} />
      )}
    </section>
  );
}
