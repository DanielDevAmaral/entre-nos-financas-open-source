import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allowedMethods } from "../src/server/api-policy.ts";
import { earlyRoutes, gatedRouteTables } from "../app/api/[...path]/routes.ts";
import { sessionRoutes } from "../app/api/[...path]/session-routes.ts";

const policy = readFileSync("src/server/api-policy.ts", "utf8");
function policySet(name: "reads" | "writes"): string[] {
  const block = policy.match(
    new RegExp(`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\)`),
  );
  assert.ok(block, `conjunto ${name} não encontrado em api-policy.ts`);
  return [...block[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}
const tables = [earlyRoutes, ...gatedRouteTables];
const handled = new Set([
  ...tables.flatMap((table) => Object.keys(table)),
  ...Object.keys(sessionRoutes),
]);
// Servida antes da guarda de sessão, fora das tabelas.
const outsideTables = new Set(["GET cron/reminders"]);

test("cada rota liberada na política tem um handler (nenhuma some do despacho)", () => {
  const expected = [
    ...policySet("reads").map((r) => `GET ${r}`),
    ...policySet("writes").map((r) => `POST ${r}`),
  ];
  const missing = expected.filter(
    (key) => !handled.has(key) && !outsideTables.has(key),
  );
  assert.deepEqual(missing, []);
});

// Handler registrado fora da política responde 404: nenhum deve sobrar.
const unreachableToday: string[] = [];

test("cada handler registrado é alcançável pela política de métodos", () => {
  const unreachable = [...handled].filter((key) => {
    const [method, route] = [
      key.split(" ")[0],
      key.slice(key.indexOf(" ") + 1),
    ];
    return !allowedMethods(route).includes(method);
  });
  assert.deepEqual(unreachable.sort(), unreachableToday);
});

test("nenhuma chave de rota se repete entre as tabelas", () => {
  const all = [...tables, sessionRoutes].flatMap((t) => Object.keys(t));
  assert.equal(new Set(all).size, all.length);
});

test("rotas abertas a leitores são as combinadas, e as demais POST ficam atrás da guarda", () => {
  assert.deepEqual(
    Object.keys(earlyRoutes).sort(),
    [
      "GET help/conversations",
      "GET help/status",
      "GET admin/families",
      "GET profile/photo",
      "GET profile/preferences",
      "POST admin/families",
      "POST auth/password",
      "POST family/sobra-paths",
      "POST help",
      "POST help/conversations",
      "POST help/conversations/open",
      "POST help/conversations/send",
      "POST memories",
      "POST profile/onboarding",
      "POST profile/preferences",
    ].sort(),
  );
});
