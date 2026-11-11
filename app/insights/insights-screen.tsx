"use client";
// Panorama: o que a casa ganha, guarda e gasta, e para onde vai. Três partes
// (Entradas e saídas, Gastos, Onde vai); cada bloco termina com uma leitura
// curta. É a aba Panorama do menu (substituiu a antiga aba Futuro).
import { useState } from "react";
import { Button } from "../button.tsx";
import type { Category } from "../month/model.ts";
import { moneyOf } from "../copilot/money.ts";
import { useInsights } from "../hooks/use-insights.ts";
import { ChoiceChips } from "./choice-chips.tsx";
import { SummaryCards } from "./summary-cards.tsx";
import { InOutPanel } from "./in-out-panel.tsx";
import { BalancePanel } from "./balance-panel.tsx";
import { CategoryPanel } from "./category-panel.tsx";
import { FixedPanel } from "./fixed-panel.tsx";
import { DaysPanel } from "./days-panel.tsx";
import { PlacesPanel } from "./places-panel.tsx";

type Tab = "io" | "spend" | "places";
const TABS = [["io", "Entradas e saídas"], ["spend", "Gastos"], ["places", "Onde vai"]] as const;

export function InsightsScreen({
  hidden,
  categories,
}: {
  hidden: boolean;
  categories: Category[];
}) {
  const [tab, setTab] = useState<Tab>("io");
  const { data, error, reload } = useInsights();
  const money = moneyOf(hidden);
  const colorByName = new Map(categories.map((c) => [c.name, c.colorIndex ?? null]));
  return (
    <div className="ds-list ins-screen">
      <div className="ds-greet">
        <p className="ds-greet-hello">Panorama</p>
      </div>
      <p className="ds-caption ins-intro">O que a casa ganha, guarda e gasta, e para onde vai.</p>
      <ChoiceChips label="Parte do panorama" options={TABS} value={tab} onChange={setTab} />
      {error && (
        <p role="alert" className="ds-caption">
          {error}{" "}
          <Button variant="text" onClick={() => void reload()}>
            Tentar novamente
          </Button>
        </p>
      )}
      {!data && !error && (
        <p role="status" className="ds-caption">
          Carregando o panorama…
        </p>
      )}
      {data && tab === "io" && (
        <>
          <SummaryCards data={data} money={money} />
          <InOutPanel data={data} money={money} hidden={hidden} />
          <BalancePanel data={data} money={money} hidden={hidden} />
        </>
      )}
      {data && tab === "spend" && (
        <>
          <CategoryPanel data={data} money={money} hidden={hidden} colorByName={colorByName} />
          <FixedPanel data={data} money={money} />
          <DaysPanel data={data} money={money} hidden={hidden} />
        </>
      )}
      {data && tab === "places" && <PlacesPanel data={data} money={money} />}
    </div>
  );
}
