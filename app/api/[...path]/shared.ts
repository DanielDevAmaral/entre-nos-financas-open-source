import type { NextResponse } from "next/server";
import { z } from "zod";
import type { Identity } from "../../../src/server/auth.ts";
import type { Database } from "../../../src/server/db.ts";
import { deployment } from "../../../src/server/deployment.ts";
import { bodyJson } from "../../../src/server/http.ts";

export type Handler = (
  db: Database,
  user: Identity,
  request: Request,
  url: URL,
) => Promise<Response>;
export type RouteTable = Record<string, Handler>;

export const routeKey = (method: string, route: string) => `${method} ${route}`;
export function findHandler(
  table: RouteTable,
  key: string,
): Handler | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

// `today` existe nos serviços de recorrência só para testes; o cliente não define "hoje".
export async function bodyWithoutToday(request: Request): Promise<unknown> {
  const body = await bodyJson(request);
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return body;
  const rest: Record<string, unknown> = { ...body };
  delete rest.today;
  return rest;
}
export const text = z.string().trim().min(1).max(120);
export const currency = z.enum(["BRL", "USD", "EUR"]);
export const authSchema = z
  .object({
    email: z.email().max(200),
    password: z.string().min(12).max(128),
  })
  .strict();
export const setupSchema = authSchema.extend({
  name: text,
  familyName: text,
  setupToken: z.string().max(512).optional(),
});
export function setSession(response: NextResponse, token: string) {
  response.cookies.set("family_session", token, {
    httpOnly: true,
    // Produção: 'strict' (proteção CSRF máxima). Dev: 'lax', porque acessar o
    // dev server por um host não-localhost (IP/hostname Tailscale, para testar
    // no celular) faz o Safari tratar requests como cross-site e, com 'strict',
    // NÃO reenvia o cookie de sessão — o login "pisca" e cai para deslogado.
    // 'lax' ainda bloqueia POST cross-site; só afeta dev (deployment local).
    sameSite: deployment().remote ? "strict" : "lax",
    path: "/",
    maxAge: 12 * 60 * 60,
    secure: deployment().remote,
  });
  return response;
}
