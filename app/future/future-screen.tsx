"use client";
import { Button } from "../button.tsx";
import { CardBillChart } from "./card-bill-chart.tsx";
import { ContributionControl } from "./contribution-control.tsx";
import { DecisionList } from "./decision-list.tsx";
import { EverydayControl } from "./everyday-control.tsx";
import { FutureProvider, useFutureContext } from "./future-context.tsx";
import { FutureDraftBar } from "./future-draft-bar.tsx";
import { GoalLanes } from "./goal-lanes.tsx";
import { Headline } from "./headline.tsx";
import { MonthStations } from "./month-stations.tsx";
import { Premises } from "./premises.tsx";
import { PurchaseSimulator } from "./purchase-simulator.tsx";
import { useFuture } from "./use-future.ts";

/**
 * Tela do Futuro (desenho A+B aprovado): frase de destaque, trilhos dos
 * objetivos, mês a mês, fatura do cartão, simulações e próximos passos. Busca
 * os próprios dados; quem a usa só passa a sessão. A fonte vem do FutureScope
 * de quem monta a página (é um componente de servidor).
 */
export function FutureScreen({ hidden, reader }: { hidden: boolean; reader: boolean }) {
  const store = useFuture();
  return (
    <FutureProvider value={store} hidden={hidden} reader={reader}>
      <FutureBody reload={store.reload} />
    </FutureProvider>
  );
}

function FutureBody({ reload }: { reload: () => Promise<void> }) {
  const f = useFutureContext();
  if (f.status === "error")
    return (
      <div className="fut-screen">
        <Headline />
        <p role="alert" className="fut-screen-note">
          Não deu para montar o futuro agora.{" "}
          <Button variant="text" onClick={() => void reload()}>
            Tentar novamente
          </Button>
        </p>
      </div>
    );
  if (!f.input)
    return (
      <div className="fut-screen" aria-busy="true">
        <Headline />
      </div>
    );
  const goals = (f.draftInput?.goals ?? []).filter((g) => g.status === "active");
  return (
    <div className="fut-screen">
      <Headline />
      <GoalLanes />
      <MonthStations />
      <CardBillChart />
      <section className="fut-screen-section" aria-labelledby="fut-try">
        <header className="fut-screen-head">
          <h2 id="fut-try" className="fut-screen-title">
            Experimentar
          </h2>
          <p className="fut-screen-lede">
            Nada aqui grava sozinho: cada mudança vira um rascunho que vocês comparam antes de salvar.
          </p>
        </header>
        <div className="fut-screen-grid">
          <PurchaseSimulator />
          <EverydayControl />
        </div>
        {goals.length > 0 ? (
          <div className="fut-screen-grid">
            {goals.map((g) => (
              <ContributionControl key={g.id} goalId={g.id} />
            ))}
          </div>
        ) : null}
      </section>
      <section className="fut-screen-section" aria-labelledby="fut-next">
        <h2 id="fut-next" className="fut-screen-title">
          Próximo passo
        </h2>
        <DecisionList />
        <Premises />
      </section>
      <FutureDraftBar />
    </div>
  );
}
