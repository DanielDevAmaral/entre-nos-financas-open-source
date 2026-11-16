"use client";
import { useRef, useState } from "react";
import { Collapsible } from "../collapsible.tsx";
import { monthLong, type Decision } from "../../src/domain/future-months.ts";
import { Button, DiffList, DisclosureButton, Icon, Segmented, type IconName } from "../ds/index.ts";
import { cx } from "../ds/shared.ts";
import { maskMoney } from "../lib/cents.ts";
import { ContributionControl } from "./contribution-control.tsx";
import { EverydayControl } from "./everyday-control.tsx";
import { useFutureContext } from "./future-context.tsx";
import { PurchaseSimulator } from "./purchase-simulator.tsx";
import { diffRows } from "./view-model.ts";

type Kind = "goal" | "purchase" | "everyday";

const CHOICES: { kind: Kind; icon: IconName; title: string; answers: string }[] = [
  { kind: "goal", icon: "flag", title: "Guardar para um objetivo", answers: "Quanto por mês e quando ele completa." },
  { kind: "purchase", icon: "card", title: "Parcelar uma compra", answers: "Quanto a fatura sobe e se a folga aguenta." },
  { kind: "everyday", icon: "calendar", title: "Mudar o gasto do dia a dia", answers: "Quanto sobra a mais (ou a menos) por mês." },
];

/** Qual painel uma sugestão abre, pelo que ela muda. */
function kindOf(d: Decision): { kind: Kind; goalId?: string } | null {
  const s = d.action?.scenario;
  if (!s) return null;
  if (s.contributions?.length) return { kind: "goal", goalId: s.contributions[0].goalId };
  if (s.purchases?.length) return { kind: "purchase" };
  if (s.everydayWeekly !== undefined) return { kind: "everyday" };
  return null;
}

/**
 * A aba Simular: escolher UMA mudança, ajustar e ver o efeito ao lado (antes →
 * depois). As sugestões do motor são atalhos que já preenchem a mudança. Nada
 * grava sem "Salvar como plano" + "Confirmar" no próprio painel do efeito.
 */
export function Simulator() {
  const f = useFutureContext();
  const goals = (f.draftInput?.goals ?? []).filter((g) => g.status === "active");
  const [kind, setKind] = useState<Kind | null>(null);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const effectRef = useRef<HTMLHeadingElement>(null);
  const suggestions = (f.draft?.decisions ?? []).filter((d) => d.action);
  const chosenGoal = goals.find((g) => g.id === goalId) ?? goals[0];
  const hasCards = (f.draftInput?.cards.length ?? 0) > 0;
  // Sem média de dia a dia (ela não é projetada), não há o que mudar nela.
  const hasEveryday = f.draftInput?.everyday.weekly != null;
  const choices = CHOICES.filter((c) =>
    c.kind === "goal" ? goals.length > 0 : c.kind === "purchase" ? hasCards : hasEveryday,
  );

  const tryIt = (d: Decision) => {
    if (!d.action) return;
    f.patch(d.action.scenario);
    const k = kindOf(d);
    if (k) {
      setKind(k.kind);
      if (k.goalId) setGoalId(k.goalId);
    }
    // No celular o efeito fica abaixo: leva o foco até lá.
    requestAnimationFrame(() => effectRef.current?.focus());
  };

  return (
    <div className="fut-sim">
      <header className="fut-screen-head">
        <h2 className="fut-sim-title">E se…?</h2>
        <p className="fut-screen-lede">
          Escolham uma mudança, ajustem o valor e vejam o efeito no futuro. Nada é gravado até vocês salvarem.
        </p>
      </header>

      <div className="fut-sim-body">
        <div className="fut-sim-work">
          {suggestions.length > 0 ? (
            <section className="fut-sim-block" aria-labelledby="fut-sim-sug">
              <h3 id="fut-sim-sug" className="fut-sim-h3">
                Sugestões a partir do plano de vocês
              </h3>
              <ul className="ds-reset fut-sim-sugs">
                {suggestions.map((d) => (
                  <li key={d.id} className="fut-sim-sug">
                    <div className="fut-sim-sug-text">
                      <p className="fut-sim-sug-title">{maskMoney(d.title, f.hidden)}</p>
                      <p className="fut-sim-sug-what">
                        Testa: {maskMoney(d.action!.label.replace(/^Simular:?\s*/, ""), f.hidden)}
                      </p>
                      <Collapsible className="fut-sim-sug-calc" summary="Ver a conta">
                        <p>{maskMoney(d.calc, f.hidden)}</p>
                        <p>{maskMoney(d.impact, f.hidden)}</p>
                      </Collapsible>
                    </div>
                    <Button variant="quiet" onClick={() => tryIt(d)} aria-label={`Testar: ${maskMoney(d.action!.label, f.hidden)}`}>
                      Testar
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="fut-sim-block" aria-labelledby="fut-sim-pick">
            <h3 id="fut-sim-pick" className="fut-sim-h3">
              {suggestions.length > 0 ? "Ou testem por conta própria" : "O que vocês querem testar?"}
            </h3>
            <ul className="ds-reset fut-sim-choices">
              {choices.map((c) => {
                const open = kind === c.kind;
                return (
                  <li key={c.kind} className="fut-sim-choice" data-open={open || undefined}>
                    <DisclosureButton
                      className="fut-sim-choice-head"
                      expanded={open}
                      controls={`fut-sim-panel-${c.kind}`}
                      onToggle={() => setKind(open ? null : c.kind)}
                      iconSize={16}
                    >
                      <span className="fut-sim-choice-icon" aria-hidden>
                        <Icon name={c.icon} size={18} />
                      </span>
                      <span className="fut-sim-choice-text">
                        <span className="fut-sim-choice-title">{c.title}</span>
                        <span className="fut-sim-choice-answers">{c.answers}</span>
                      </span>
                    </DisclosureButton>
                    {open ? (
                      <div id={`fut-sim-panel-${c.kind}`} className="fut-sim-panel">
                        {c.kind === "goal" && chosenGoal ? (
                          <>
                            {goals.length > 1 ? (
                              <Segmented
                                label="Objetivo"
                                size="sm"
                                value={chosenGoal.id}
                                options={goals.map((g) => ({ value: g.id, label: g.name }))}
                                onChange={setGoalId}
                              />
                            ) : null}
                            <ContributionControl key={chosenGoal.id} goalId={chosenGoal.id} />
                          </>
                        ) : null}
                        {c.kind === "purchase" ? <PurchaseSimulator titled={false} /> : null}
                        {c.kind === "everyday" ? <EverydayControl /> : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>

        <section className="fut-sim-effect" aria-labelledby="fut-sim-effect" aria-live="polite">
          <h3 id="fut-sim-effect" ref={effectRef} tabIndex={-1} className="fut-sim-h3">
            O que muda
          </h3>
          {f.dirty ? (
            <>
              {f.describe.length > 0 ? (
                <ul className="ds-reset fut-sim-applied" aria-label="Mudanças testadas">
                  {f.describe.map((line) => (
                    <li key={line}>{maskMoney(line, f.hidden)}</li>
                  ))}
                </ul>
              ) : null}
              <DiffList rows={diffRows(f.diff, f.hidden)} empty="Com essa mudança, nada muda no horizonte." />
              {confirming && f.canSave ? (
                <p className="fut-sim-note alert alert-soft alert-info" role="status">
                  Gravar os novos aportes a partir de {f.draftInput ? monthLong(f.draftInput.startMonth) : "agora"}? Os planos
                  anteriores ficam no histórico.
                </p>
              ) : (
                <p className="fut-sim-note">
                  {f.canSave
                    ? "Os aportes podem virar o plano de vocês. Compras e dia a dia ficam só na simulação."
                    : "Compras e dia a dia são só simulação: servem para decidir, não viram plano."}
                </p>
              )}
              <div className="fut-sim-actions">
                {f.canSave ? (
                  confirming ? (
                    <>
                      <Button busy={f.saving} busyLabel="Salvando…" onClick={() => void f.save().then(() => setConfirming(false))}>
                        Confirmar
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirming(false)}>
                        Voltar
                      </Button>
                    </>
                  ) : (
                    <Button onClick={() => setConfirming(true)}>Salvar como plano</Button>
                  )
                ) : null}
                {!confirming ? (
                  <Button variant="quiet" onClick={f.discard}>
                    Descartar
                  </Button>
                ) : null}
              </div>
              {f.error ? (
                <p role="alert" className="fut-sim-note alert alert-soft alert-error">
                  {f.error}
                </p>
              ) : null}
            </>
          ) : (
            <p className={cx("fut-sim-empty")}>
              Nada mudou ainda. Testem uma sugestão ou ajustem um valor e o efeito aparece aqui.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
