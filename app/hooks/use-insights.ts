"use client";
// Dados do Panorama (GET family/insights). Só leitura.
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { InsightsWire } from "../../src/server/insights.ts";

export function useInsights() {
  const [data, setData] = useState<InsightsWire | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async (signal?: AbortSignal) => {
    try {
      setData(await api<InsightsWire>("family/insights", undefined, signal));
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
  return { data, error, reload };
}
