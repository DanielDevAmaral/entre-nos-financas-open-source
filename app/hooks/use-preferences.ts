"use client";
/**
 * Hook de preferências. Uma responsabilidade: buscar e gerenciar as
 * PREFERÊNCIAS da pessoa (tema/accent/ordem de cards). Porta a parte de
 * preferências do load() de family.tsx. Quem precisa aplicar tema/accent no
 * DOM faz isso no consumidor — este hook só gerencia o dado.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.ts";
import {
  defaultPreferences,
  type Preferences,
} from "../../src/domain/preferences.ts";
import type { AuthUser } from "./use-auth.ts";

export type UsePreferences = {
  /** Preferências efetivas: defaultPreferences enquanto não há logada/dado. */
  preferences: Preferences;
  /** false até as preferências DESTA pessoa chegarem (evita abrir o tour cedo). */
  loaded: boolean;
  loadFailed: boolean;
  /** Atualiza só o estado local (gancho para persistir depois). */
  updatePreferences: (p: Preferences) => void;
  /** Rebusca as preferências da pessoa logada. */
  reload: () => Promise<void>;
};

export function usePreferences(user: AuthUser | null): UsePreferences {
  const [personal, setPersonal] = useState<{
    email: string;
    preferences: Preferences;
  } | null>(null);

  const email = user?.email ?? null;
  const request = useRef<AbortController | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);

  const reload = useCallback(async () => {
    request.current?.abort();
    setFailedFor(null);
    if (!email) {
      setPersonal(null);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    try {
      const prefs = await api<Preferences>("profile/preferences", undefined, controller.signal);
      if (controller.signal.aborted) return;
      setPersonal((prior) =>
        prior?.email === email &&
        prior.preferences.revision >= prefs.revision &&
        (!prefs.onboarding_done || prior.preferences.onboarding_done)
          ? prior
          : { email, preferences: prefs },
      );
    } catch {
      if (!controller.signal.aborted) setFailedFor(email);
    }
  }, [email]);

  useEffect(() => {
    void reload();
    return () => request.current?.abort();
  }, [reload]);

  const updatePreferences = useCallback(
    (p: Preferences) => {
      if (email) setPersonal({ email, preferences: p });
    },
    [email],
  );

  const loaded = !!email && personal?.email === email;
  const preferences =
    loaded && personal ? personal.preferences : defaultPreferences;

  return { preferences, loaded, loadFailed: !!email && failedFor === email, updatePreferences, reload };
}
