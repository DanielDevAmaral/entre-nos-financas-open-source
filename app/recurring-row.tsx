"use client";
// Uma conta que se repete, com "É conta fixa? Sim / Não". O resultado aparece
// na própria linha.
import { useState } from "react";
import { Row } from "./ds/row.tsx";
import { Button } from "./button.tsx";
import { CategoryIcon } from "./family-categories.tsx";
import { formatted } from "../src/domain/format.ts";
import type { RecurringAccount } from "../src/server/recurrences.ts";
import type { Decision } from "./hooks/use-recurring.ts";

function status(item: RecurringAccount): string {
  if (item.decision === "confirm") return "Conta fixa: entra na data certa.";
  if (item.decision === "dismiss") return "Não é conta fixa: conta como dia a dia.";
  return item.by_category
    ? "Já entra como conta fixa pela categoria."
    : "Ainda não marcada: conta como dia a dia.";
}

export function RecurringRow({
  item,
  reader,
  hidden,
  decide,
}: {
  item: RecurringAccount;
  reader: boolean;
  hidden: boolean;
  decide: (item: RecurringAccount, decision: Decision) => Promise<void>;
}) {
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState("");
  const run = async (decision: Decision) => {
    if (item.decision === decision) return;
    setBusy(decision);
    setError("");
    try {
      await decide(item, decision);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const money = hidden ? "••••" : formatted(item.cents, "BRL");
  const sub = [
    `${money} · todo dia ${item.day}`,
    item.account ? `cartão ${item.account}` : null,
    item.category,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Row icon={<CategoryIcon name={item.category ?? "Sem categoria"} />} title={item.label} sub={sub} bordered>
      <small className="recurring-status">{status(item)}</small>
      {!reader && (
        <div className="recurring-actions" role="group" aria-label={`${item.label} é conta fixa?`}>
          <Button
            variant={item.decision === "confirm" ? "primary" : "default"}
            aria-pressed={item.decision === "confirm"}
            busy={busy === "confirm"}
            disabled={busy !== null}
            onClick={() => void run("confirm")}
          >
            É conta fixa
          </Button>
          <Button
            variant={item.decision === "dismiss" ? "primary" : "default"}
            aria-pressed={item.decision === "dismiss"}
            busy={busy === "dismiss"}
            disabled={busy !== null}
            onClick={() => void run("dismiss")}
          >
            Não é
          </Button>
        </div>
      )}
      {error && (
        <p className="cop-err" role="alert">
          {error}
        </p>
      )}
    </Row>
  );
}
