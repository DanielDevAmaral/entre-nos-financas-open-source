"use client";
import { useEffect, useRef, useState } from "react";
import type { Cards, CardProjection } from "./family-cards-model.ts";

/** Fatura que VENCE no mês (AC3.3). Reusa a projeção da aba Futuro; é complementar, falhar não quebra o painel. */
export function useCardProjection(month: string): CardProjection | null {
  const [projection, setProjection] = useState<CardProjection | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setProjection(null);
    void fetch("/api/cards/projection?month=" + month, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setProjection(d as CardProjection);
      })
      .catch(() => {
        // Complementar; silencia para não quebrar o painel de cartões.
      });
    return () => controller.abort();
  }, [month]);
  return projection;
}

/** Abre e rola até o cartão quando a URL traz #card-<conta>. */
export function useRevealCardFromHash(
  cards: Cards,
  onReveal: (cardId: string) => void,
) {
  const revealedHash = useRef("");
  useEffect(() => {
    let frame = 0;
    const reveal = () => {
      if (!location.hash.startsWith("#card-")) revealedHash.current = "";
      if (revealedHash.current === location.hash) return;
      const card = cards.find(
        (c) => location.hash === "#card-" + c.local_account_id,
      );
      if (card) {
        revealedHash.current = location.hash;
        onReveal(card.id);
        frame = requestAnimationFrame(() =>
          document
            .getElementById("card-" + card.local_account_id)
            ?.scrollIntoView({ block: "start", behavior: "instant" }),
        );
      }
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => {
      window.removeEventListener("hashchange", reveal);
      cancelAnimationFrame(frame);
    };
  }, [cards, onReveal]);
}
