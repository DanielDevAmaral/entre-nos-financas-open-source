"use client";
// Contas que se repetem (GET recurrences) e a marcação conta por conta
// (POST recurrences/decision). Depois de salvar, recarrega a lista e avisa a
// tela (onChanged) para ela refazer as contas.
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { RecurringAccount } from "../../src/server/recurrences.ts";

export type Decision = "confirm" | "dismiss";

export function useRecurring(onChanged?: () => void) {
  const [items, setItems] = useState<RecurringAccount[] | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async (signal?: AbortSignal) => {
    try {
      setItems(await api<RecurringAccount[]>("recurrences", undefined, signal));
      setError("");
    } catch (e) {
      if (!signal?.aborted) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  const decide = useCallback(
    async (item: RecurringAccount, decision: Decision) => {
      await api("recurrences/decision", {
        scope: item.scope,
        merchant_key: item.merchant_key,
        decision,
      });
      await reload();
      onChanged?.();
    },
    [reload, onChanged],
  );

  return { items, error, reload, decide };
}
