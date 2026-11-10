"use client";
/**
 * Hook de dados do mês. Uma responsabilidade: buscar os DADOS do mês da API
 * (`family/month` e `family/projection`) para o mês/moeda atuais. Porta a parte
 * de dados do load() de family.tsx, com o mesmo race guard: um contador de
 * sequência (useRef) incrementado a cada busca; o resultado só é aplicado se a
 * sequência ainda for a atual (resposta velha não sobrescreve nova), e o cleanup
 * do efeito incrementa a sequência para cancelar uma busca em voo. Só busca
 * quando `enabled` (usuária logada). Não sabe de auth nem de preferências.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.ts";
import type { readState } from "../../src/server/state.ts";
import type { readRoutine } from "../../src/server/routine.ts";
import type { readCards } from "../../src/server/cards.ts";
import type { ProjectionMonthWire } from "../../src/server/projection.ts";
import type { Currency } from "../../src/domain/finance.ts";

export type Data = {
  cards: Awaited<ReturnType<typeof readCards>>;
  state: Awaited<ReturnType<typeof readState>>;
  routine: Awaited<ReturnType<typeof readRoutine>>;
};

export type UseMonthData = {
  data: Data | null;
  projection: ProjectionMonthWire | null;
  loading: boolean;
  error: string;
  reload: () => Promise<void>;
};

export function useMonthData(
  month: string,
  currency: Currency,
  enabled: boolean,
): UseMonthData {
  const [data, setData] = useState<Data | null>(null);
  const [projection, setProjection] = useState<ProjectionMonthWire | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestSequence = useRef(0);

  const reload = useCallback(async () => {
    const seq = ++requestSequence.current;
    if (!enabled) {
      // Deslogada: não há o que buscar. NÃO zeramos o `data` aqui — fazê-lo em
      // cada tick em que `enabled` oscila (StrictMode em dev chama o efeito 2x,
      // e `user` muda de referência a cada reload do auth) fazia a tela piscar
      // dados reais e cair no placeholder. Mantemos o último `data`; quem
      // consome decide o que mostrar por `!!user`. (A troca de usuária real é
      // coberta pelo reload do auth + este guard: sem user, nada é buscado.)
      console.log("[use-month-data] skip (disabled)", { seq, month, currency });
      return;
    }
    console.log("[use-month-data] fetch start", { seq, month, currency });
    setLoading(true);
    setError("");
    let next: Data | null = null;
    let proj: ProjectionMonthWire | null = null;
    let monthError: string | null = null;
    
    try {
      const [monthResult, projResult] = await Promise.allSettled([
        api<Data>(
          "family/month?" + new URLSearchParams({ month, currency }),
        ),
        api<ProjectionMonthWire>("family/projection?" + new URLSearchParams({ month, currency })),
      ]);
      
      if (monthResult.status === "fulfilled") {
        next = monthResult.value;
      } else {
        monthError = monthResult.reason instanceof Error ? monthResult.reason.message : "Falha ao carregar o mês.";
      }
      
      // A projeção é opcional: falha não invalida o mês
      if (projResult.status === "fulfilled") {
        proj = projResult.value;
      } else {
        console.warn(
          "[use-month-data] projecao falhou",
          projResult.reason instanceof Error
            ? projResult.reason.message
            : String(projResult.reason),
        );
      }
      
      if (seq === requestSequence.current) {
        console.log("[use-month-data] fetch apply", {
          seq,
          stateMonth: next?.state.month ?? null,
          items: next?.routine.items.length ?? 0,
        });
        if (next) setData(next);
        // Sempre aplica (null se falhou): nunca mostra a projeção de outro mês.
        setProjection(proj);
      } else {
        console.log("[use-month-data] fetch DISCARDED (stale)", {
          seq,
          current: requestSequence.current,
        });
      }
    } finally {
      if (seq === requestSequence.current) {
        setLoading(false);
        setError(monthError ?? "");
      }
    }
  }, [month, currency, enabled]);

  useEffect(() => {
    void reload();
    return () => {
      requestSequence.current++;
    };
  }, [reload]);

  return { data, projection, loading, error, reload };
}
