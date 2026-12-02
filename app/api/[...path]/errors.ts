import { z } from "zod";
import { AdministrationError } from "../../../src/server/administration.ts";
import { logSecurity } from "../../../src/server/api-policy.ts";
import { RateLimitError } from "../../../src/server/rate-limit.ts";
import { HttpError, json } from "../../../src/server/http.ts";
import { UserError } from "../../../src/server/imports.ts";
import { AlreadyInSeriesError } from "../../../src/server/recurrence-from-event.ts";

export function errorResponse(error: unknown, requestId: string) {
  if (error instanceof AdministrationError)
    return json({ error: error.message }, 403);
  if (error instanceof RateLimitError) {
    logSecurity("rate_limited", requestId, 429);
    const response = json({ error: error.message }, 429);
    response.headers.set("Retry-After", String(error.retryAfter));
    return response;
  }
  if (error instanceof HttpError) {
    logSecurity("input_rejected", requestId, error.status);
    return json({ error: error.message }, error.status);
  }
  if (error instanceof AlreadyInSeriesError) {
    logSecurity("input_rejected", requestId, 400);
    return json(
      { error: error.message, recurrence_id: error.recurrenceId },
      400,
    );
  }
  if (error instanceof UserError) {
    logSecurity("input_rejected", requestId, 400);
    return json({ error: error.message }, 400);
  }
  if (error instanceof z.ZodError) {
    logSecurity("input_rejected", requestId, 400);
    return json(
      { error: "Dados inválidos. Confira os campos e tente novamente." },
      400,
    );
  }
  // Não registrar objetos de erro: drivers podem incluir SQL e dados privados.
  const code =
    error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "INTERNAL";
  console.error(
    "finance_api_failure",
    /^[A-Z0-9_]{1,32}$/.test(code) ? code : "INTERNAL",
  );
  return json(
    {
      error:
        "Não foi possível concluir. Confira os campos, vínculos e permissões. Nenhuma alteração parcial foi confirmada.",
    },
    400,
  );
}
