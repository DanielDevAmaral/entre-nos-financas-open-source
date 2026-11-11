"use client";
import { InsightsScreen } from "./insights-screen.tsx";
import { PeriodLoading } from "../shell/period-loading";
import { useSession } from "../session/session-context";
import { usePeriodData } from "../hooks/use-period-data.ts";
import { monthCategories } from "../month/screen-input.ts";

/** Página /panorama: precisa só das categorias do mês para colorir os gráficos. */
export function InsightsPage() {
  const session = useSession();
  const period = usePeriodData();
  if (!period.data)
    return <PeriodLoading error={period.error} onRetry={period.reload} />;
  return (
    <InsightsScreen
      hidden={session.hidden}
      categories={monthCategories(period.data.state.categories)}
    />
  );
}
