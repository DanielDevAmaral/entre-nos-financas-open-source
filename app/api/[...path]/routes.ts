import { earlyRoutes } from "./early-routes.ts";
import { exportRoutes } from "./export-routes.ts";
import { importRoutes } from "./import-routes.ts";
import { readRoutes } from "./read-routes.ts";
import { recordRoutes } from "./record-routes.ts";
import type { RouteTable } from "./shared.ts";
import { writeRoutes } from "./write-routes.ts";

// Rotas que leitores (somente leitura) também podem chamar, mesmo via POST.
export { earlyRoutes };
// Rotas que exigem permissão de escrita quando o método não é GET.
export const gatedRouteTables: RouteTable[] = [
  readRoutes,
  writeRoutes,
  recordRoutes,
  importRoutes,
  exportRoutes,
];
