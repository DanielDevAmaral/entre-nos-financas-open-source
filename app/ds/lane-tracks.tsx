"use client";
import type { CSSProperties } from "react";
import { ChangedText } from "./animated-money.tsx";
import { Icon } from "./icon.tsx";
import { columnAt, flagAt, laneFill } from "./lane-tracks-model.ts";
import type { Lane } from "./types.ts";
import { useTween } from "./use-motion.ts";

export type { Lane } from "./types.ts";

/**
 * Um trilho por item: a barra vai do início até o ponto final (ou além do
 * horizonte) e um cursor vertical marca a coluna selecionada. Clicar no trilho
 * seleciona a coluna; o mesmo existe por teclado em outro controle da tela.
 * Não sabe o que cada trilho representa.
 */
export function LaneTracks({
  label,
  lanes,
  columns,
  selected,
  onSelect,
}: {
  label: string;
  lanes: Lane[];
  columns: number;
  selected: number;
  onSelect: (i: number) => void;
}) {
  const fills = useTween(lanes.map((l) => laneFill(l.end, columns)), 460);
  const flags = useTween(lanes.map((l) => flagAt(l.end, columns) ?? 1), 460);
  const cursor = useTween([columns > 0 ? (selected + 0.5) / columns : 0], 380)[0];

  return (
    <div className="ds-reset ds-lanes" role="group" aria-label={label}>
      {lanes.map((l, k) => {
        const hasFlag = flagAt(l.end, columns) !== null;
        const passed = l.end !== null && selected >= l.end;
        return (
          <div key={l.key} className="ds-lanes-lane" style={{ "--lane-color": l.color } as CSSProperties}>
            <span className="ds-lanes-name">{l.label}</span>
            <div
              className="ds-lanes-track"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                onSelect(columnAt((e.clientX - rect.left) / rect.width, columns));
              }}
            >
              <span className="ds-lanes-run" style={{ width: `${(fills[k] ?? 0) * 100}%` }} />
              {hasFlag ? (
                <span
                  className="ds-lanes-flag"
                  style={{ left: `${(flags[k] ?? 0) * 100}%` }}
                  data-passed={passed || undefined}
                  aria-hidden
                >
                  <Icon name="flag" size={13} />
                </span>
              ) : (
                <span className="ds-lanes-beyond" aria-hidden>
                  <Icon name="right" size={13} />
                </span>
              )}
            </div>
            <span className="ds-lanes-end">
              <ChangedText value={l.endLabel} />
            </span>
          </div>
        );
      })}
      <span
        className="ds-lanes-cursor"
        aria-hidden
        style={{ left: `calc(var(--lane-label) + (100% - var(--lane-label) - var(--lane-end)) * ${cursor})` }}
      />
    </div>
  );
}
