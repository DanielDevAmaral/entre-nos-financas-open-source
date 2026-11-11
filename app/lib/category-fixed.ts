// Marca uma categoria como fixa (ou variável). Único caminho do cliente para
// POST categories/fixed: usado pela lista de categorias e pelo seletor de
// categoria dos formulários.
import { api } from "./api.ts";

export function saveCategoryFixed(id: string, fixed: boolean): Promise<unknown> {
  return api("categories/fixed", { id, fixed });
}
