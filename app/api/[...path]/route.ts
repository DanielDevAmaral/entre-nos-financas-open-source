import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { allowedMethods } from "../../../src/server/api-policy.ts";
import { identity } from "../../../src/server/auth.ts";
import { getDb } from "../../../src/server/db.ts";
import { assertLocal, json } from "../../../src/server/http.ts";
import { limitClient, limitUser } from "../../../src/server/rate-limit.ts";
import { errorResponse } from "./errors.ts";
import { importBatchRoute } from "./import-batch-route.ts";
import { earlyRoutes, gatedRouteTables } from "./routes.ts";
import { cronReminders, sessionRoutes } from "./session-routes.ts";
import { findHandler, routeKey } from "./shared.ts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
type Context = { params: Promise<{ path: string[] }> };

async function handle(request: Request, context: Context) {
  const requestId = randomUUID();
  const response = await handleRequest(request, context, requestId);
  response.headers.set("X-Request-Id", requestId);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
async function handleRequest(
  request: Request,
  context: Context,
  requestId: string,
) {
  try {
    const mutating = request.method !== "GET";
    const segments = (await context.params).path;
    const route = segments.join("/");
    if (route === "cron/reminders" && request.method === "GET")
      return await cronReminders(request);
    assertLocal(request, mutating);
    const methods = allowedMethods(route);
    if (!methods.length)
      return json({ error: "Operação não encontrada." }, 404);
    if (!methods.includes(request.method)) {
      const response = json({ error: "Método não permitido." }, 405);
      response.headers.set("Allow", methods.join(", "));
      return response;
    }
    const db = await getDb();
    await limitClient(db, request, route);
    const token = (await cookies()).get("family_session")?.value;
    const user = await identity(db, token);
    const key = routeKey(request.method, route);
    const sessionRoute = Object.hasOwn(sessionRoutes, key)
      ? sessionRoutes[key]
      : undefined;
    if (sessionRoute)
      return await sessionRoute({ db, request, user, token, requestId });
    if (!user)
      return json({ error: "Entre na sua conta para continuar." }, 401);
    await limitUser(db, user, route, request.method);
    const url = new URL(request.url);
    const early = findHandler(earlyRoutes, key);
    if (early) return await early(db, user, request, url);
    if (mutating && user.role === "reader")
      return json({ error: "Seu acesso é somente para leitura." }, 403);
    for (const table of gatedRouteTables) {
      const handler = findHandler(table, key);
      if (handler) return await handler(db, user, request, url);
    }
    const batch = await importBatchRoute(db, user, request, segments);
    if (batch) return batch;
    return json({ error: "Operação não encontrada." }, 404);
  } catch (error) {
    return errorResponse(error, requestId);
  }
}
export const GET = handle;
export const POST = handle;
