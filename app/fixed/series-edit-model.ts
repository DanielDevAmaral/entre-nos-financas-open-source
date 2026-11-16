import { plainMoney } from "../../src/domain/format.ts";
import type { Frequency } from "../../src/domain/recurrence.ts";
import { fixedPayload, validateFixed, type FixedFormErrors, type FixedFormValues } from "./fixed-form-model.ts";

type EditSource = {
  label: string;
  planned_cents: string | null;
  category_id: string | null;
  recurrence: { frequency: Frequency; every: number; occurrence_date: string };
};

/** Valores iniciais do "Editar conta fixa", a partir da conta deste mês. */
export function seriesEditValues(item: EditSource): FixedFormValues {
  const { frequency, every, occurrence_date } = item.recurrence;
  const simple = every === 1 && frequency !== "day";
  // "A cada N anos" vira "a cada 12N meses": o formulário não tem unidade ano.
  const customEvery = frequency === "year" ? every * 12 : every;
  return {
    label: item.label,
    frequency: simple ? frequency : "custom",
    every: String(customEvery),
    unit: frequency === "year" ? "month" : frequency,
    amount: item.planned_cents ? plainMoney(item.planned_cents) : "",
    startDate: occurrence_date,
    categoryId: item.category_id ?? "",
    endDate: "",
  };
}

/** Erros do formulário: a próxima data não pode ser antes desta conta. */
export function seriesEditErrors(v: FixedFormValues, from: string): FixedFormErrors {
  const all = validateFixed(v, { date: from });
  if (all.startDate && v.startDate < from && /^\d{4}-\d{2}-\d{2}$/.test(v.startDate))
    all.startDate = "As mudanças valem a partir desta conta. Escolha esta data ou uma depois.";
  delete all.since;
  return all;
}

/** O que muda na série, no formato de `recurrences/apply`; null enquanto há erro. */
export function seriesChanges(v: FixedFormValues, from: string): Record<string, unknown> | null {
  if (Object.keys(seriesEditErrors(v, from)).length) return null;
  const p = fixedPayload({ ...v, since: "" }, { date: from, eventId: "" });
  if (!p) return null;
  return {
    label: p.label,
    expected_cents: p.expected_cents,
    frequency: p.frequency,
    every: p.every,
    start_date: p.start_date,
    ...(p.category_id ? { category_id: p.category_id } : {}),
    ...(p.end_date ? { end_date: p.end_date } : {}),
  };
}
