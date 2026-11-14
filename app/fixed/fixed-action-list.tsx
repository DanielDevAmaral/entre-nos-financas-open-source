"use client";
import { Button } from "../button";
import type { ActionEntry, FixedAction } from "./fixed-actions-model.ts";

/** Uma linha por ação; a desabilitada continua visível e aponta para o motivo. */
export function FixedActionList({
  entries,
  reasonId,
  onChoose,
}: {
  entries: ActionEntry[];
  reasonId: string;
  onChoose: (action: FixedAction) => void;
}) {
  return (
    <div className="fixed-actions">
      {entries.map((entry) => (
        <Button
          key={entry.id}
          disabled={!entry.enabled}
          aria-describedby={entry.enabled ? undefined : reasonId}
          onClick={() => onChoose(entry.id)}
        >
          <strong>{entry.title}</strong>
          <small>{entry.hint}</small>
        </Button>
      ))}
    </div>
  );
}
