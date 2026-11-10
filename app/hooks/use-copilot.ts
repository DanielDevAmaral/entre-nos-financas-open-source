"use client";
// Dados da tela Copiloto: objetivos (GET reserves) e, como complemento, os
// investimentos e as faturas futuras que a aba Futuro já usa. As escritas
// passam pela mesma API e recarregam os objetivos depois.
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Goal } from "../copilot/model.ts";
import type { readInvestments } from "../../src/server/future.ts";
import type { readCardProjection } from "../../src/server/cards.ts";

export type Investments = Awaited<ReturnType<typeof readInvestments>>;
export type CardProjection = Awaited<ReturnType<typeof readCardProjection>>;

export type CopilotWrite =
  | { kind: "deposit" | "withdrawal"; goal_id: string; amount: string }
  | { kind: "void"; id: string }
  | { kind: "location"; goal_id: string; location: "same_account" | "elsewhere"; version: number };

export function useCopilot(today: string) {
  const month = today.slice(0, 7);
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [investments, setInvestments] = useState<Investments | null>(null);
  const [bills, setBills] = useState<CardProjection | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async (signal?: AbortSignal) => {
    try {
      setGoals(await api<Goal[]>("reserves", undefined, signal));
      setError("");
    } catch (e) {
      if (!signal?.aborted) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    // Complementares: falha não bloqueia a tela, o bloco só não aparece.
    void api<Investments>("investments?month=" + month, undefined, controller.signal)
      .then(setInvestments)
      .catch(() => {});
    void api<CardProjection>("cards/projection?month=" + month, undefined, controller.signal)
      .then(setBills)
      .catch(() => {});
    return () => controller.abort();
  }, [month, reload]);

  // Lança o erro da API para o cartão mostrar no próprio lugar da ação.
  const write = useCallback(
    async (w: CopilotWrite) => {
      if (w.kind === "void")
        await api("reserves/void", { id: w.id, reason: "Desfeito na tela Copiloto" });
      else if (w.kind === "location")
        await api("reserves/location", {
          goal_id: w.goal_id,
          location: w.location,
          version: w.version,
        });
      else
        await api("reserves/movement", {
          goal_id: w.goal_id,
          kind: w.kind,
          amount: w.amount,
          date: today,
        });
      await reload();
    },
    [reload, today],
  );

  return { goals, investments, bills, error, reload, write };
}
