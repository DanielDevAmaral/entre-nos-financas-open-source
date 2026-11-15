"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Segmented } from "../../ds/index.ts";
import { FutureScreen } from "../../future/index.ts";
import { useSession } from "../../session/session-context";

type Tab = "futuro" | "agora";
const TABS: { value: Tab; label: string }[] = [
  { value: "futuro", label: "Futuro" },
  { value: "agora", label: "Agora" },
];

/** O Futuro com a sessão: ocultar valores e modo leitura vêm daqui. */
export function FutureSlot() {
  const session = useSession();
  return <FutureScreen hidden={session.hidden} reader={session.reader} />;
}

/**
 * Alterna entre o Futuro (padrão) e o Agora (reservas e margem do mês, a tela
 * anterior). A aba fica na URL (?aba=agora) para voltar ao mesmo lugar.
 */
export function CopilotoTabs({ future, now }: { future: ReactNode; now: ReactNode }) {
  const [tab, setTab] = useState<Tab>("futuro");
  useEffect(() => {
    if (new URLSearchParams(location.search).get("aba") === "agora") setTab("agora");
  }, []);
  const pick = (t: Tab) => {
    setTab(t);
    const url = new URL(location.href);
    if (t === "agora") url.searchParams.set("aba", "agora");
    else url.searchParams.delete("aba");
    history.replaceState(history.state, "", url);
  };
  return (
    <>
      <div className="fut-tabs">
        <Segmented label="Parte do Copiloto" value={tab} options={TABS} onChange={pick} />
      </div>
      {tab === "futuro" ? future : now}
    </>
  );
}
