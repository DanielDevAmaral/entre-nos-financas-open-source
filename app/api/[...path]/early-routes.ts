import {
  readPreferences,
  savePreferences,
  readProfilePhoto,
  completeOnboarding,
} from "../../../src/server/preferences.ts";
import { readSobraPaths } from "../../../src/server/context-notes.ts";
import { saveMemory } from "../../../src/server/ai-assistant-memories.ts";
import {
  listFamilies,
  registerFamily,
} from "../../../src/server/administration.ts";
import {
  createConversation,
  listConversations,
  openConversation,
  sendChat,
} from "../../../src/server/chat-history.ts";
import { askHelp, helpStatus } from "../../../src/server/help.ts";
import { z } from "zod";
import {
  hashPassword,
  issueSession,
  verifyPassword,
} from "../../../src/server/auth.ts";
import { UserError } from "../../../src/server/imports.ts";
import { bodyJson, json } from "../../../src/server/http.ts";
import type { Handler } from "./shared.ts";
import { setSession } from "./shared.ts";

export const earlyRoutes: Record<string, Handler> = {
  "GET admin/families": async (db, user) =>
    json({ families: await listFamilies(db, user) }),
  "POST admin/families": async (db, user, request) =>
    json(await registerFamily(db, user, await bodyJson(request, 8192))),
  "GET profile/preferences": async (db, user) =>
    json(await readPreferences(db, user)),
  "POST profile/preferences": async (db, user, request) =>
    json(await savePreferences(db, user, await bodyJson(request))),
  "POST profile/onboarding": async (db, user, request) => {
    z.object({})
      .strict()
      .parse(await bodyJson(request));
    return json(await completeOnboarding(db, user));
  },
  "GET profile/photo": async (db, user) => {
    const photo = await readProfilePhoto(db, user);
    return new Response(photo ? new Uint8Array(photo) : null, {
      status: photo ? 200 : 404,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  },
  "POST auth/password": async (db, user, request) => {
    const input = z
      .object({
        current: z.string().min(12).max(128),
        password: z.string().min(12).max(128),
      })
      .strict()
      .parse(await bodyJson(request));
    const current = (
      await db.query<{ password_hash: string }>(
        "SELECT password_hash FROM users WHERE id=$1",
        [user.userId],
      )
    ).rows[0];
    if (
      !current ||
      !(await verifyPassword(input.current, current.password_hash))
    )
      throw new UserError("Senha atual inválida.");
    const hash = await hashPassword(input.password);
    await db.transaction(async (tx) => {
      await tx.query("UPDATE users SET password_hash=$1 WHERE id=$2", [
        hash,
        user.userId,
      ]);
      await tx.query("DELETE FROM sessions WHERE user_id=$1", [user.userId]);
    });
    return setSession(json({ ok: true }), await issueSession(db, user.userId));
  },
  "POST help": async (db, user, request) =>
    json(await askHelp(db, user, await bodyJson(request))),
  "POST memories": async (db, user, request) =>
    json(await saveMemory(db, user, await bodyJson(request))),
  "GET help/status": async () => json(helpStatus()),
  "GET help/conversations": async (db, user, request) =>
    json(
      await listConversations(
        db,
        user,
        Number(new URL(request.url).searchParams.get("offset") || 0),
      ),
    ),
  "POST help/conversations": async (db, user, request) =>
    json(await createConversation(db, user, await bodyJson(request))),
  "POST help/conversations/open": async (db, user, request) =>
    json(await openConversation(db, user, await bodyJson(request))),
  "POST help/conversations/send": async (db, user, request) =>
    json(await sendChat(db, user, await bodyJson(request))),
  // Leitura que usa corpo (POST): leitor também pode, não grava nada.
  "POST family/sobra-paths": async (db, user, request) =>
    json(await readSobraPaths(db, user, await bodyJson(request))),
};
