"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "./button";
import { Collapsible } from "./collapsible";
import { Icon } from "./ds/icon";
import { Panel } from "./ds/panel";
import type { Tone } from "./ds/shared";
import { StatusChip } from "./ds/status-chip";
import { useAsyncAction } from "./use-async-action";

type Config = {
  publicKey: string;
  schedulerReady: boolean;
  enabledDevices: number;
  lastDelivery?: string | null;
};
type Device = {
  supported: boolean;
  needsInstall: boolean;
  permission: NotificationPermission | "unsupported";
  subscribed: boolean;
  platform: string;
};
async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    cache: "no-store",
    headers:
      body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      data.error || "Não foi possível concluir. Tente novamente.",
    );
  return data;
}
async function readyWorker() {
  await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new Error(
                "O serviço de notificações não iniciou. Recarregue o app e tente novamente.",
              ),
            ),
          12000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}
export function NotificationsPanel() {
  const [config, setConfig] = useState<Config | null>(null);
  const [device, setDevice] = useState<Device | null>(null);
  const { busy, error, notice, setError, setNotice, run } = useAsyncAction({
    fallbackError: "Tente novamente.",
  });
  const refresh = useCallback(async () => {
    const ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone =
      matchMedia("(display-mode: standalone)").matches ||
      !!(navigator as Navigator & { standalone?: boolean }).standalone;
    const supported =
      isSecureContext &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    const registration = supported
      ? await navigator.serviceWorker.getRegistration("/")
      : undefined;
    const subscription = registration
      ? await registration.pushManager.getSubscription()
      : null;
    setDevice({
      supported,
      needsInstall: ios && !standalone,
      permission:
        "Notification" in window ? Notification.permission : "unsupported",
      subscribed: !!subscription,
      platform: ios
        ? "iPhone / iPad"
        : /Android/.test(navigator.userAgent)
          ? "Android"
          : "Desktop",
    });
    setConfig(await request<Config>("notifications"));
  }, []);
  useEffect(() => {
    const update = () => {
      if (document.visibilityState !== "hidden")
        void refresh().catch((e) => setError(e.message));
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [refresh]);
  const [pending, setPending] = useState<ActionId | null>(null);
  function work(
    id: ActionId,
    action: () => Promise<void>,
    after: (() => Promise<void>) | undefined = refresh,
  ) {
    setPending(id);
    void run(action, after).finally(() => setPending(null));
  }
  async function enable() {
    if (!device || !config || !device.supported || device.needsInstall)
      throw new Error(
        "Instale e abra o app pela Tela de Início do iPhone para ativar as notificações.",
      );
    // Permission must be requested directly from the user's click, before network or worker waits.
    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (permission !== "granted")
      throw new Error(
        "A permissão não foi concedida. Abra os ajustes de notificações do aparelho ou as permissões deste site no navegador.",
      );
    const registration = await readyWorker();
    const key = Uint8Array.from(
      atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/")),
      (c) => c.charCodeAt(0),
    );
    let subscription = await registration.pushManager.getSubscription();
    const previousKey = subscription?.options.applicationServerKey;
    if (
      subscription &&
      previousKey &&
      (new Uint8Array(previousKey).length !== key.length ||
        new Uint8Array(previousKey).some((v, i) => v !== key[i]))
    ) {
      await request("notifications/unsubscribe", {
        endpoint: subscription.endpoint,
      });
      await subscription.unsubscribe();
      subscription = null;
    }
    subscription ??= await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key,
    });
    await request("notifications/subscribe", subscription.toJSON());
    setNotice(
      "Notificações ativadas neste aparelho. Agora envie um teste para conferir a entrega.",
    );
  }
  const status = device ? deviceStatus(device) : null;
  const active = !!device?.subscribed && device.permission === "granted";
  const canEnable =
    !!config &&
    !!device?.supported &&
    !device.needsInstall &&
    device.permission !== "denied";
  return (
    <div role="region" aria-label="Configurar notificações" className="notification-settings">
    <Panel
      title="Lembrete diário"
      meta={config ? devicesLabel(config.enabledDevices) : undefined}
      className="mb-0"
    >
      <p className="ds-caption">
        Receba um lembrete diário quando houver contas para conferir. Nomes e
        valores ficam protegidos dentro do app.
      </p>
      {device && status && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface-2/60 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <strong className="text-sm font-semibold text-ink">
              {device.platform} · este aparelho
            </strong>
            <StatusChip tone={status.tone} label={status.label} />
          </div>
          <p className="m-0 text-sm leading-relaxed text-muted">{status.detail}</p>
          {device.needsInstall && (
            <p className="m-0 text-sm leading-relaxed text-muted">
              No iPhone/iPad com iOS 16.4 ou mais recente: Safari → Compartilhar →
              Adicionar à Tela de Início. Abra pelo ícone do Entre Nós e toque em
              Ativar neste aparelho.
            </p>
          )}
        </div>
      )}
      {config && !config.schedulerReady && (
        <p className="m-0 flex items-start gap-2.5 rounded-xl border border-border px-4 py-3 text-sm leading-relaxed text-muted">
          <Icon name="info" size={16} className="mt-0.5 shrink-0 text-muted" />
          <span>
            O agendamento diário precisa ser ativado pelo administrador. Você já
            pode ativar este aparelho e testar a entrega.
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {active ? (
          <Button
            variant="primary"
            busy={pending === "test"}
            busyLabel="Enviando…"
            disabled={busy}
            onClick={() =>
              work("test", async () => {
                const registration = await readyWorker();
                const sub = await registration.pushManager.getSubscription();
                if (!sub)
                  throw new Error(
                    "Ative primeiro as notificações neste aparelho.",
                  );
                try {
                  await request("notifications/test", {
                    endpoint: sub.endpoint,
                  });
                } catch (e) {
                  // Falha esperada (limite, serviço recusou): mostra na tela sem estourar o overlay do dev.
                  setError(e instanceof Error ? e.message : "Tente novamente.");
                  return;
                }
                setNotice(
                  "Teste aceito pelo serviço de push. Confira a notificação neste aparelho; isso não confirma que ela já apareceu na tela.",
                );
              })
            }
          >
            Enviar teste
          </Button>
        ) : (
          <Button
            variant="primary"
            busy={pending === "enable"}
            busyLabel="Ativando…"
            disabled={busy || !canEnable}
            onClick={() => work("enable", enable)}
          >
            Ativar neste aparelho
          </Button>
        )}
        {device?.subscribed && (
          <Button
            variant="text"
            busy={pending === "disable"}
            busyLabel="Desativando…"
            disabled={busy}
            onClick={() =>
              work("disable", async () => {
                const registration =
                  await navigator.serviceWorker.getRegistration("/");
                const sub = await registration?.pushManager.getSubscription();
                if (sub) {
                  await request("notifications/unsubscribe", {
                    endpoint: sub.endpoint,
                  });
                  await sub.unsubscribe();
                }
                setNotice("Notificações desativadas somente neste aparelho.");
              })
            }
          >
            Desativar neste aparelho
          </Button>
        )}
        <Button
          variant="text"
          icon="refresh"
          busy={pending === "verify"}
          busyLabel="Verificando…"
          disabled={busy}
          onClick={() =>
            work(
              "verify",
              async () => {
                await refresh();
                setNotice("Diagnóstico atualizado.");
              },
              undefined,
            )
          }
        >
          Verificar configuração
        </Button>
      </div>
      {error && (
        <p
          className="m-0 rounded-xl border border-danger/25 bg-danger-bg px-4 py-3 text-sm font-medium text-danger"
          role="alert"
        >
          {error}
        </p>
      )}
      {notice && !error && (
        <p
          className="m-0 rounded-xl border border-ok/25 bg-ok-bg/70 px-4 py-3 text-sm font-medium text-ink"
          role="status"
        >
          {notice}
        </p>
      )}
      <Collapsible summary="O teste não apareceu?">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>
            No iPhone, use o app instalado na Tela de Início. Confira Ajustes →
            Notificações → Entre Nós e os modos Foco.
          </li>
          <li>
            No Android, confira as permissões do site e do navegador, as
            notificações do sistema e a economia de bateria.
          </li>
          <li>
            No desktop, permita notificações no navegador e no sistema. Confira
            Não Perturbe e mantenha o navegador autorizado a funcionar em
            segundo plano.
          </li>
          <li>
            Se trocou de navegador ou reinstalou o app, ative novamente nesse
            aparelho. Cada instalação tem sua própria inscrição.
          </li>
        </ul>
      </Collapsible>
      <p className="ds-caption">
        O lembrete diário é agendado para a janela entre 9h e 10h, no horário de
        Brasília. A entrega depende da conexão, do serviço de push e dos ajustes
        do aparelho; não é um alarme com horário exato.{" "}
        {config &&
          (config.lastDelivery
            ? "Último lembrete aceito pelo serviço de push: " +
              new Date(
                config.lastDelivery + "T12:00:00-03:00",
              ).toLocaleDateString("pt-BR") +
              "."
            : "Ainda não há lembrete diário registrado como enviado.")}
      </p>
    </Panel>
    </div>
  );
}

type ActionId = "enable" | "test" | "disable" | "verify";

function devicesLabel(count: number) {
  if (count === 0) return "Nenhum aparelho ativo";
  return count === 1 ? "1 aparelho ativo" : `${count} aparelhos ativos`;
}

function deviceStatus(device: Device): {
  tone: Tone;
  label: string;
  detail: string;
} {
  if (device.needsInstall)
    return {
      tone: "warn",
      label: "Falta instalar",
      detail: "Falta abrir o app pela Tela de Início.",
    };
  if (!device.supported)
    return {
      tone: "neutral",
      label: "Indisponível",
      detail:
        "Este navegador não oferece notificações Web Push. Tente um navegador compatível.",
    };
  if (device.permission === "denied")
    return {
      tone: "danger",
      label: "Bloqueado",
      detail: "Permissão bloqueada nos ajustes do aparelho ou navegador.",
    };
  if (device.permission !== "granted")
    return {
      tone: "warn",
      label: "Falta permitir",
      detail: "Você ainda precisa permitir as notificações.",
    };
  if (device.subscribed)
    return {
      tone: "ok",
      label: "Ativo",
      detail:
        "Permissão concedida e inscrição presente. Envie um teste para confirmar.",
    };
  return {
    tone: "warn",
    label: "Falta ativar",
    detail: "Permissão concedida. Falta ativar este aparelho.",
  };
}
