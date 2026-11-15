"use client";
import type { Decision } from "../../src/domain/future-months.ts";
import { Icon, type IconName } from "../ds/index.ts";
import { IconBadge } from "../ds/icon-badge.tsx";
import { cx, type Tone } from "../ds/shared.ts";
import { Button } from "../button.tsx";
import { maskMoney } from "../lib/cents.ts";
import { useFutureContext } from "./future-context.tsx";

const TONE: Record<Decision["tone"], { tone: Tone; icon: IconName }> = {
  atencao: { tone: "warn", icon: "alert" },
  oportunidade: { tone: "ok", icon: "spark" },
  info: { tone: "neutral", icon: "info" },
};

/**
 * As próximas decisões que a projeção enxerga, cada uma com a conta e o
 * impacto. "Testar" aplica a sugestão ao rascunho; nunca grava. Não decide nada:
 * a lista vem pronta do motor.
 */
export function DecisionList() {
  const f = useFutureContext();
  const list = f.draft?.decisions ?? [];
  if (list.length === 0) return <p className={cx("ds-reset", "fut-decisions-empty")}>Nenhuma decisão pendente neste horizonte.</p>;
  return (
    <ol className={cx("ds-reset", "fut-decisions")}>
      {list.map((d) => (
        <li key={d.id} className="fut-decisions-item">
          <IconBadge size="sm" tone={TONE[d.tone].tone} icon={<Icon name={TONE[d.tone].icon} size={16} />} />
          <div className="fut-decisions-body">
            <h3 className="fut-decisions-title">{maskMoney(d.title, f.hidden)}</h3>
            <p className="fut-decisions-calc">{maskMoney(d.calc, f.hidden)}</p>
            <p className="fut-decisions-impact">{maskMoney(d.impact, f.hidden)}</p>
            {d.action ? (
              <Button
                variant="text"
                aria-label={`Testar: ${maskMoney(d.action.label, f.hidden)}`}
                onClick={() => f.patch(d.action!.scenario)}
              >
                Testar
              </Button>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
