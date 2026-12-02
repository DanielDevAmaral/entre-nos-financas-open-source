import { z } from "zod";
import { isAdministrator } from "../../../src/server/administration.ts";
import { logSecurity } from "../../../src/server/api-policy.ts";
import {
  AuthError,
  createFamily,
  digest,
  hashPassword,
  issueSession,
  login,
  type Identity,
} from "../../../src/server/auth.ts";
import type { Database } from "../../../src/server/db.ts";
import { deployment, validSecret } from "../../../src/server/deployment.ts";
import { assertCronHost, bodyJson, json } from "../../../src/server/http.ts";
import { getDb } from "../../../src/server/db.ts";
import { sendDueReminders } from "../../../src/server/notifications.ts";
import {
  cleanSecurityState,
  consumeLimit,
} from "../../../src/server/rate-limit.ts";
import { authSchema, setSession, setupSchema } from "./shared.ts";

export type SessionContext = {
  db: Database;
  request: Request;
  user: Identity | null;
  token: string | undefined;
  requestId: string;
};
type SessionHandler = (c: SessionContext) => Promise<Response>;

export async function cronReminders(request: Request) {
  if (
    !validSecret(
      request.headers.get("authorization")?.replace(/^Bearer /, ""),
      process.env.CRON_SECRET,
    )
  )
    return json({ error: "Acesso recusado." }, 403);
  assertCronHost(request);
  const cronDb = await getDb();
  await cleanSecurityState(cronDb);
  return json(await sendDueReminders(cronDb));
}

// auth/dev-reset é público por natureza (reset sem login), mas só vive em
// dev: o próprio handler rejeita com 404 fora de dev (DEV_ALLOWED_HOST ausente
// ou deployment remoto).
export const sessionRoutes: Record<string, SessionHandler> = {
  "GET auth/status": async ({ db, user }) => {
    const configured =
      (await db.query("SELECT 1 FROM users LIMIT 1")).rows.length > 0;
    return json({
      configured,
      user: user
        ? { ...user, administrator: await isAdministrator(db, user.userId) }
        : null,
      hosted: deployment().remote,
    });
  },
  "POST auth/setup": async ({ db, request }) => {
    const body = await bodyJson(request, 4096);
    if (
      deployment().remote &&
      !validSecret(
        (body as Record<string, unknown>)?.setupToken,
        process.env.SETUP_TOKEN,
      )
    )
      return json({ error: "Código de configuração inválido." }, 403);
    const input = setupSchema.parse(body);
    const id = await createFamily(db, input, true);
    return setSession(json({ ok: true }), await issueSession(db, id));
  },
  "POST auth/login": async ({ db, request, requestId }) => {
    const input = authSchema.parse(await bodyJson(request, 4096));
    await consumeLimit(db, "auth-account", input.email.toLowerCase(), 10, 900);
    try {
      const response = setSession(
        json({ ok: true }),
        await login(db, input.email, input.password),
      );
      logSecurity("login_ok", requestId, 200);
      return response;
    } catch (error) {
      logSecurity("login_failed", requestId, 401);
      return json(
        {
          error:
            error instanceof AuthError
              ? error.message
              : "Acesso recusado. Tente novamente.",
        },
        401,
      );
    }
  },
  "POST auth/logout": async ({ db, token }) => {
    if (token)
      await db.query("DELETE FROM sessions WHERE token_hash=$1", [
        digest(token),
      ]);
    const response = json({ ok: true });
    response.cookies.set("family_session", "", {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 0,
      secure: deployment().remote,
    });
    return response;
  },
  "POST auth/dev-reset": async ({ db, request }) => {
    if (deployment().remote || !process.env.DEV_ALLOWED_HOST)
      return json({ error: "Operação não encontrada." }, 404);
    const input = z
      .object({
        email: z.string().email(),
        password: z.string().min(12).max(128),
      })
      .strict()
      .parse(await bodyJson(request, 4096));
    const hash = await hashPassword(input.password);
    const result = await db.query(
      "UPDATE users SET password_hash=$1 WHERE email=$2",
      [hash, input.email.toLowerCase()],
    );
    if (!result.affectedRows)
      return json({ error: "E-mail não encontrado." }, 404);
    await db.query(
      "DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email=$1)",
      [input.email.toLowerCase()],
    );
    // Limpa o bloqueio por tentativas (auth_attempts usa o hash do e-mail,
    // mesma chave de login()). Sem isto, resetar a senha não destrava o
    // "Muitas tentativas. Aguarde 15 minutos" e o login continua barrado.
    await db.query("DELETE FROM auth_attempts WHERE email_hash=$1", [
      digest(input.email.toLowerCase()),
    ]);
    return json({ ok: true, reset: input.email.toLowerCase() });
  },
};
