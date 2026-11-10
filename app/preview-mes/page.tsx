"use client";
// Rota da tela Mês (origem: preview descartável). Compõe os hooks reais
// (auth + navegação de mês + dados do mês). Quando NÃO logada, mostra um login
// leve (mesma API auth/login do app) — porque a home trava em alguns devices e
// esta rota serve como porta de entrada para validar com dados reais. Quando
// logada, renderiza a tela Mês SÓ com os dados reais do banco — sem mock, sem
// fallback. Logs de diagnóstico no console rastreiam cada render para caçar o
// "pisca" dos dados.
import { useEffect, useState, type FormEvent } from "react";
import { MonthScreen } from "../month-screen.tsx";
import type { ProjectionView } from "../projection-view.ts";
import { useAuth } from "../hooks/use-auth.ts";
import { useMonth } from "../hooks/use-month.ts";
import { useMonthData } from "../hooks/use-month-data.ts";
import { monthMode } from "../../src/domain/projection-month.ts";
import {
  inMonth,
  summarizeCategories,
  summarizeFlowBuckets,
  summarizeUpcoming,
  withinHorizon,
} from "../projection-view.ts";
import { api } from "../lib/api.ts";
import type { Currency } from "../../src/domain/finance.ts";

export default function PreviewMes() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const { user, auth, reload } = useAuth();
  const { month, setMonth } = useMonth();
  const currency = "BRL" as const satisfies Currency;
  const { data, projection, loading, error, reload: reloadMonth } = useMonthData(
    month,
    currency,
    !!user,
  );

  // Guard do family.tsx: só confia nos itens quando o `data` em mãos é do mês
  // e da moeda pedidos (sem isso, mostra itens do mês errado durante o fetch).
  const periodReady =
    !!data &&
    data.state.month === month + "-01" &&
    data.state.currency === currency;
  // Dados reais são a ÚNICA fonte. Sem mock, sem fallback: mês sem itens mostra
  // o mês real vazio.
  const items = periodReady
    ? data!.routine.items.filter((i) => i.currency === currency)
    : [];
  const categories = periodReady
    ? data!.state.categories.map((c) => ({
        id: c.id,
        name: c.name,
        colorIndex: c.color_index,
      }))
    : [];
  // Saldo atual: soma dos saldos das contas na moeda corrente (centavos). Só
  // quando o período carregou e há conta com saldo conhecido; senão null, e a
  // tela mostra "informe o saldo" (sem inventar projeção).
  const balanceCents = periodReady
    ? (() => {
        const withBalance = data!.state.accounts.filter(
          (acc) => acc.currency === currency && acc.balance_cents != null,
        );
        if (withBalance.length === 0) return null;
        return withBalance
          .reduce((sum, acc) => sum + BigInt(acc.balance_cents!), 0n)
          .toString();
      })()
    : null;

  // Projeção de caixa (motor F0/F1): converte o retrato do coletor (ProjectionWire,
  // já em centavos-string no fio — ver src/server/projection.ts) para o
  // ProjectionView que a tela consome. F2: usamos `shown` do coletor (o número
  // de "quanto dá pra gastar"), que o motor SÓ preenche nos estados com folga
  // calculável (COM_RESSALVA/CONFIRMADO); nos demais vem null e a tela mostra a
  // palavra do estado em vez de um número — nunca fabricamos "0", que o
  // MonthScreen pintaria como alarme falso de "Sem espaço". horizonEnd (fim da
  // janela) alimenta o rótulo "Livre até DD/MM". Os
  // baldes de "Seu mês" e a lista "O que vem" reusam summarizeFlowBuckets /
  // summarizeUpcoming (app/projection-view.ts) — a MESMA soma/ordenação que
  // toProjectionView usa — em vez de reimplementar ou zerar os valores aqui.
  // O coletor devolve fluxos além de horizonEnd (o motor os ignora no saldo);
  // a tela recorta igual ao motor para as somas baterem com o herói.
  // Só confia na projeção quando é do mês pedido (evita a velha durante o
  // fetch). closed/unavailable não têm flows/series: nada é montado.
  const projectionReady =
    !!projection && projection.monthStart === month + "-01";
  const fullProjection =
    projectionReady &&
    (projection.mode === "current" || projection.mode === "future")
      ? projection
      : null;
  const horizonFlows = fullProjection
    ? withinHorizon(fullProjection.flows, fullProjection.horizonEnd)
    : [];
  // Os três resumos (Seu mês, O que vem, Composição) olham só o mês pedido; a
  // curva, o pior dia e o número do topo seguem na janela do horizonte.
  const monthFlows = fullProjection
    ? inMonth(horizonFlows, fullProjection.monthStart, fullProjection.monthEnd)
    : [];
  const projectionView: ProjectionView | null = fullProjection
    ? {
        hero: {
          availableCents: fullProjection.shown,
          nextIncomeDate: fullProjection.nextIncomeDate,
          horizonEnd: fullProjection.horizonEnd,
          state: fullProjection.state,
          low: {
            day: fullProjection.low.cons.day,
            cents: fullProjection.low.cons.cents,
          },
        },
        flow: summarizeFlowBuckets(monthFlows),
        upcoming: summarizeUpcoming(monthFlows),
        categories: summarizeCategories(monthFlows),
        path: fullProjection.series.map((p) => ({
          day: p.day,
          cents: p.cons,
        })),
        gaps: fullProjection.gaps.map((g) => ({
          key: g.key,
          reason: g.reason,
          impactCents: g.impact,
        })),
        // future: saldo previsto no 1º dia do mês (startCents, pode ser null:
        // nunca fabricamos 0). current: saldo de partida do motor, como antes.
        start:
          fullProjection.mode === "future"
            ? { cents: fullProjection.startCents, date: fullProjection.monthStart }
            : {
                cents: fullProjection.sConf,
                date: fullProjection.snapshotDate,
              },
        deficit: fullProjection.deficit,
      }
    : null;

  // Modo da tela: com projeção do mês, o do servidor manda. Se a projeção falhou
  // (null e não carregando), deriva localmente pelo mesmo cálculo do servidor
  // para um mês 2+ à frente mostrar o aviso em vez de conteúdo normal.
  const localMode =
    projection === null && !loading
      ? monthMode(
          new Intl.DateTimeFormat("sv-SE", {
            timeZone: "America/Sao_Paulo",
          }).format(new Date()),
          month,
        )
      : undefined;
  const screenMode = projectionReady ? projection.mode : localMode;

  // LOG DE DIAGNÓSTICO: imprime, A CADA render, qual VISTA a tela mostra agora
  // (carregando / login / mês real). O "pisca" é a vista alternando; o console
  // mostra a sequência exata. Remover quando confirmado.
  const view = !auth
    ? "LOADING(auth)"
    : !user
      ? "LOGIN"
      : loading || !periodReady
        ? "LOADING(mes)"
        : items.length === 0
          ? "EMPTY"
          : "REAL";
  console.log("[preview-mes] view=" + view, {
    hasData: !!data,
    dataMonth: data?.state.month ?? null,
    periodReady,
    itemsLen: items.length,
    loading,
  });

  // Aplica o tema no :root via effect (não no render) para não divergir a
  // hidratação SSR/cliente.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Login leve: reusa a API auth/login do app; no sucesso, recarrega o auth.
  const [busy, setBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  async function onLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setLoginError("");
    try {
      await api("auth/login", form);
      await reload();
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : "Não foi possível entrar.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onLogout() {
    try {
      await api("auth/logout", {});
    } catch {
      // ignora erro de rede: o recarregar do auth reflete o estado real.
    }
    await reload();
  }

  const themeToggle = (
    <button
      type="button"
      className="ds-chip"
      onClick={() => setTheme(theme === "light" ? "dark" : "light")}
    >
      Tema: {theme === "light" ? "claro" : "escuro"}
    </button>
  );

  // auth ainda carregando: aguarda (evita piscar o login antes de saber).
  if (!auth) {
    return (
      <div
        className="family-app"
        style={{ minHeight: "100dvh", background: "var(--family-bg)" }}
      >
        <div style={{ textAlign: "center", padding: "40px 18px" }}>
          <p className="ds-caption">Carregando…</p>
        </div>
      </div>
    );
  }

  // Não logada: formulário de login (mesma API do app). É a porta de entrada
  // desta rota quando a home trava no device. Sem prévia de exemplo — a tela
  // só mostra dados reais depois do login.
  if (!user) {
    return (
      <div
        className="family-app"
        style={{ minHeight: "100dvh", background: "var(--family-bg)" }}
      >
        <div
          style={{ maxWidth: 430, margin: "0 auto", padding: "40px 22px 60px" }}
        >
          <div style={{ display: "flex", justifyContent: "center" }}>
            {themeToggle}
          </div>
          <h1 style={{ marginTop: 24 }}>Entrar para ver o mês</h1>
          <p className="ds-caption" style={{ marginBottom: 20 }}>
            Entre com a conta do app para ver os dados do seu mês.
          </p>
          <form onSubmit={onLogin} style={{ display: "grid", gap: 14 }}>
            <label style={{ display: "grid", gap: 6 }}>
              E-mail
              <input
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                required
              />
            </label>
            <label style={{ display: "grid", gap: 6 }}>
              Senha
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                minLength={12}
                maxLength={128}
                required
              />
            </label>
            {loginError ? (
              <p className="family-error" role="alert">
                {loginError}
              </p>
            ) : null}
            <button type="submit" className="ds-button primary" disabled={busy}>
              {busy ? "Entrando…" : "Entrar"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Logada: tela Mês só com dados reais. Enquanto o período do `data` em mãos
  // não bate com o mês pedido, mostramos "carregando" em vez de dados de outro
  // mês — sem nunca cair em mock.
  return (
    <div
      className="family-app"
      style={{ minHeight: "100dvh", background: "var(--family-bg)" }}
    >
      <div
        style={{
          display: "flex",
          gap: 8,
          flexDirection: "column",
          alignItems: "center",
          padding: "10px 0",
          borderBottom: "1px solid var(--family-line)",
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          {themeToggle}
          <button type="button" className="ds-chip" onClick={onLogout}>
            Sair
          </button>
        </div>
        {error && !loading ? (
          <>
            <p className="family-error" role="alert">
              Não foi possível carregar o mês.
            </p>
            <button
              type="button"
              className="ds-button"
              onClick={() => void reloadMonth()}
            >
              Tentar de novo
            </button>
          </>
        ) : loading || !periodReady ? (
          <p className="ds-caption">Carregando o mês…</p>
        ) : items.length === 0 ? (
          <p className="ds-caption">Este mês ainda não tem lançamentos.</p>
        ) : null}
      </div>
      <div style={{ maxWidth: 430, margin: "0 auto", padding: "0 18px 60px" }}>
        {periodReady ? (
          <MonthScreen
            items={items}
            categories={categories}
            month={month}
            currency={currency}
            onMoveMonth={setMonth}
            balanceCents={balanceCents}
            projection={projectionView}
            mode={screenMode}
            statusWord={projectionReady ? projection.statusWord : undefined}
          />
        ) : null}
      </div>
    </div>
  );
}
