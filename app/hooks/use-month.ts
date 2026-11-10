"use client";
/**
 * Hook de navegação de mês. Uma responsabilidade: qual mês e qual filtro
 * estão selecionados na tela. Estado PURO de navegação/filtro — não busca
 * dados nem conhece a API; quem precisa dos lançamentos recebe `month` por
 * argumento. Porta a parte de navegação de mês de family.tsx.
 */
import { useCallback, useState } from "react";

export type MonthFilter = "all" | "open" | "done";

export type UseMonth = {
  /** Mês selecionado no formato 'YYYY-MM'. */
  month: string;
  filter: MonthFilter;
  setMonth: (m: string) => void;
  /** Avança (n>0) ou volta (n<0) n meses, preservando o ano corretamente. */
  moveMonth: (n: number) => void;
  setFilter: (f: MonthFilter) => void;
};

/** Mês atual 'YYYY-MM' no fuso de São Paulo (igual today() de family.tsx). */
function currentMonth(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  })
    .format(new Date())
    .slice(0, 7);
}

export function useMonth(): UseMonth {
  const [month, setMonth] = useState(currentMonth);
  const [filter, setFilter] = useState<MonthFilter>("all");

  const moveMonth = useCallback((n: number) => {
    setMonth((prev) => {
      const [y, m] = prev.split("-").map(Number);
      return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
    });
  }, []);

  return { month, filter, setMonth, moveMonth, setFilter };
}
