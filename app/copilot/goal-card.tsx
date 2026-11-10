"use client";
// Um cartão por objetivo: saldo, quanto falta, leitura curta, histórico e
// ações, tudo no mesmo lugar. Sem o expand do StatBanner porque as ações não
// podem ficar dentro de um <button>; o histórico usa a Disclosure.
import { useState } from "react";
import { StatBanner } from "../ds/stat-banner.tsx";
import { StatusChip } from "../ds/status-chip.tsx";
import { caption, chip, insight, railPct, reached, saved, type Goal } from "./model.ts";
import type { Money } from "./money.ts";
import type { CopilotWrite } from "../hooks/use-copilot.ts";
import { GoalHistory } from "./goal-history.tsx";
import { GoalActions } from "./goal-actions.tsx";
import { GoalLocation } from "./goal-location.tsx";

export function GoalCard({
  goal,
  today,
  money,
  reader,
  write,
}: {
  goal: Goal;
  today: string;
  money: Money;
  reader: boolean;
  write: (w: CopilotWrite) => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const status = chip(goal);
  const note = goal.movements.length ? insight(goal, today, money) : "";
  return (
    <StatBanner
      eyebrow={goal.name}
      value={money(saved(goal))}
      caption={caption(goal, money)}
      trailing={<StatusChip tone={status.tone} label={status.label} />}
      rail={railPct(goal)}
      railTone={reached(goal) ? "ok" : "accent"}
    >
      {message && (
        <p className="ds-caption" role="status">
          {message}
        </p>
      )}
      {note && (
        <p className="ds-caption">
          <b>{note}</b>
        </p>
      )}
      <GoalHistory goal={goal} money={money} />
      {!reader &&
        (goal.location === null ? (
          <GoalLocation goal={goal} write={write} />
        ) : (
          <GoalActions goal={goal} money={money} write={write} onDone={setMessage} />
        ))}
    </StatBanner>
  );
}
