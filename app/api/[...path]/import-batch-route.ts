import { z } from "zod";
import type { Identity } from "../../../src/server/auth.ts";
import { asUser, type Database } from "../../../src/server/db.ts";
import { bodyJson, json } from "../../../src/server/http.ts";
import {
  confirmBatch,
  remapPreview,
  reviewSchema,
  saveReview,
  UserError,
} from "../../../src/server/imports.ts";

async function readBatch(db: Database, user: Identity, id: string) {
  return json(
    await asUser(db, user.userId, async (tx) => {
      const batch = (
        await tx.query<Record<string, unknown> & { account_id: string }>(
          "SELECT b.*,b.period_start::text,b.period_end::text,f.filename FROM import_batches b JOIN source_files f ON f.id=b.source_id WHERE b.id=$1 AND b.household_id=$2",
          [id, user.familyId],
        )
      ).rows[0];
      if (!batch) throw new UserError("Importação indisponível.");
      const rows = (
        await tx.query(
          "SELECT s.*,EXISTS(SELECT 1 FROM event_sources es WHERE es.staged_id=s.id) AS recorded,s.transaction_date::text,s.processing_date::text,s.due_date::text,s.amount_cents::text,s.counter_amount_cents::text,coalesce((SELECT json_agg(json_build_object('id',e.id,'description',e.description,'date',e.transaction_date::text)) FROM economic_events e JOIN ledger_entries l ON l.event_id=e.id WHERE e.household_id=s.household_id AND e.kind IN ('transfer','card_payment','investment_buy','investment_sell','fx') AND l.account_id=$3 AND l.amount_cents=s.amount_cents AND l.currency=s.currency AND abs(e.transaction_date-s.transaction_date)<=3),'[]') AS link_candidates FROM staged_transactions s WHERE s.batch_id=$1 AND s.household_id=$2 ORDER BY s.ordinal",
          [id, user.familyId, batch.account_id],
        )
      ).rows;
      return { batch, rows };
    }),
  );
}

const batchActions: Record<
  string,
  (
    db: Database,
    user: Identity,
    request: Request,
    id: string,
  ) => Promise<Response>
> = {
  review: async (db, user, request, id) => {
    const input = z
      .object({ rows: z.array(reviewSchema).min(1).max(500) })
      .strict()
      .parse(await bodyJson(request));
    await saveReview(db, user, id, input.rows);
    return json({ ok: true });
  },
  account: async (db, user, request, id) => {
    const input = z
      .object({ account_id: z.uuid() })
      .strict()
      .parse(await bodyJson(request));
    await remapPreview(db, user, id, input.account_id);
    return json({ ok: true });
  },
  confirm: async (db, user, request, id) => {
    await bodyJson(request);
    return json(await confirmBatch(db, user, id));
  },
};

// `imports/:id` (GET) e `imports/:id/{review,account,confirm}` (POST).
// Devolve null quando o caminho não é de lote, para o chamador responder 404.
export async function importBatchRoute(
  db: Database,
  user: Identity,
  request: Request,
  segments: string[],
): Promise<Response | null> {
  if (segments[0] !== "imports" || segments.length < 2) return null;
  const id = z.uuid().parse(segments[1]);
  const mutating = request.method !== "GET";
  if (segments.length === 2 && request.method === "GET")
    return readBatch(db, user, id);
  const action = segments[2];
  if (mutating && action && Object.hasOwn(batchActions, action))
    return batchActions[action](db, user, request, id);
  return null;
}
