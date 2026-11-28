import type { Transaction } from "@electric-sql/pglite";
import { z } from "zod";
import type { Observation } from "../domain/bank-analysis.ts";
import { MANUAL_INCOME_NOTE, matchIncome } from "../domain/income-detection.ts";
import type { Identity } from "./auth.ts";
import { asUser, recordAudit, type Database } from "./db.ts";
import { UserError } from "./imports.ts";
import {
  RECURRENCE_COLUMNS,
  horizonEnd,
  loadDatesResolver,
  lockRecurrences,
  syncSeries,
  type RecurrenceRow,
} from "./recurrence-sync.ts";

// Geração: cada série de entrada não pausada, desde start_date até o fim do mês atual + 2.
// A política de criação do item (reaproveitar/pular) mora em recurrence-income.ts.
export async function syncIncomeSeries(tx: Transaction, userId: string, familyId: string): Promise<void> {
  await lockRecurrences(tx, familyId);
  const { rows } = await tx.query<RecurrenceRow>(
    `SELECT ${RECURRENCE_COLUMNS} FROM recurrences WHERE household_id=$1 AND purpose='income' AND NOT paused ORDER BY created_at, id`,
    [familyId],
  );
  const resolver = await loadDatesResolver(tx, familyId);
  const through = horizonEnd();
  for (const r of rows) await syncSeries(tx, userId, r, r.start_date, through, resolver);
}

type OccurrenceRow = {
  id: string;
  occurrence_date: string;
  expected_date: string;
  account_id: string;
  match_text: string;
  date_rule: string;
  expected_cents: string;
  match_bank_transaction_id: string | null;
  match_state: string;
  match_note: string;
};

// Detecção: atualiza SÓ match_* das ocorrências de entrada. Nunca toca no item.
export async function detectIncomeMatches(tx: Transaction, familyId: string, bank: Observation[]): Promise<void> {
  const { rows } = await tx.query<OccurrenceRow>(
    `SELECT o.id, o.occurrence_date::text AS occurrence_date, o.expected_date::text AS expected_date,
            r.account_id, r.match_text, r.date_rule, r.expected_cents::text AS expected_cents,
            o.match_bank_transaction_id, o.match_state, o.match_note
       FROM recurrence_occurrences o
       JOIN recurrences r ON r.household_id=o.household_id AND r.id=o.recurrence_id
       JOIN monthly_items i ON i.household_id=o.household_id AND i.id=o.monthly_item_id
      WHERE o.household_id=$1 AND r.purpose='income' AND NOT r.paused AND NOT i.archived
        AND r.account_id IS NOT NULL AND r.match_text IS NOT NULL
      ORDER BY o.occurrence_date, o.id`,
    [familyId],
  );
  for (const o of rows) {
    if (
      o.match_note === MANUAL_INCOME_NOTE &&
      o.match_bank_transaction_id !== null &&
      bank.some((b) => b.id === o.match_bank_transaction_id && !b.missing)
    ) {
      continue;
    }
    const m = matchIncome(
      {
        account_id: o.account_id,
        match_text: o.match_text,
        business_window: o.date_rule === "fifth_business_day",
        expected_cents: o.expected_cents,
      },
      o.occurrence_date.slice(0, 7),
      o.expected_date,
      bank,
    );
    if (m.bank_transaction_id === o.match_bank_transaction_id && m.state === o.match_state && m.note === o.match_note) continue;
    await tx.query(
      "UPDATE recurrence_occurrences SET match_bank_transaction_id=$3, match_state=$4, match_note=$5 WHERE household_id=$1 AND id=$2",
      [familyId, o.id, m.bank_transaction_id, m.state, m.note],
    );
  }
}

const confirmSchema = z
  .object({
    occurrence_id: z.uuid(),
    bank_transaction_id: z.uuid(),
  })
  .strict();

export async function confirmIncomeMatch(
  db: Database,
  user: Identity,
  raw: unknown,
): Promise<{ ok: true }> {
  if (!["owner", "editor"].includes(user.role))
    throw new UserError("Seu acesso é somente para leitura.");
  const input = confirmSchema.parse(raw);
  return asUser(db, user.userId, async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      "bank-analysis:" + user.familyId,
    ]);
    const occ = (
      await tx.query<{
        id: string;
        occurrence_date: string;
        account_id: string | null;
        monthly_item_id: string;
        item_status: string;
        item_event_id: string | null;
      }>(
        `SELECT o.id, o.occurrence_date::text AS occurrence_date, r.account_id,
                o.monthly_item_id, i.status AS item_status, i.event_id AS item_event_id
           FROM recurrence_occurrences o
           JOIN recurrences r ON r.household_id=o.household_id AND r.id=o.recurrence_id
           JOIN monthly_items i ON i.household_id=o.household_id AND i.id=o.monthly_item_id
          WHERE o.household_id=$1 AND o.id=$2 AND r.purpose='income' AND NOT r.paused AND NOT i.archived
          FOR UPDATE OF o, i`,
        [user.familyId, input.occurrence_id],
      )
    ).rows[0];
    if (!occ || !occ.account_id)
      throw new UserError("Recebimento previsto não encontrado.");
    const bt = (
      await tx.query<{
        id: string;
        transaction_date: string;
        amount_cents: string;
        event_id: string | null;
      }>(
        `SELECT id, transaction_date::text AS transaction_date, amount_cents::text AS amount_cents, event_id
           FROM bank_transactions
          WHERE household_id=$1 AND id=$2 AND local_account_id=$3
            AND amount_cents>0 AND NOT missing AND to_char(transaction_date,'YYYY-MM')=$4`,
        [user.familyId, input.bank_transaction_id, occ.account_id, occ.occurrence_date.slice(0, 7)],
      )
    ).rows[0];
    if (!bt)
      throw new UserError("Crédito não encontrado nessa conta e mês.");
    await tx.query(
      "UPDATE recurrence_occurrences SET match_bank_transaction_id=$3, match_state='detected', match_note=$4 WHERE household_id=$1 AND id=$2",
      [user.familyId, occ.id, bt.id, MANUAL_INCOME_NOTE],
    );
    if (bt.event_id !== null && occ.item_event_id === null && occ.item_status !== "done") {
      const duplicate = await tx.query(
        "SELECT id FROM monthly_items WHERE household_id=$1 AND event_id=$2 AND id<>$3 AND NOT archived",
        [user.familyId, bt.event_id, occ.monthly_item_id],
      );
      if (!duplicate.rows.length) {
        await tx.query(
          `UPDATE monthly_items
              SET status='done', paid_cents=$3, paid_date=$4, event_id=$5, version=version+1, updated_at=now()
            WHERE household_id=$1 AND id=$2`,
          [user.familyId, occ.monthly_item_id, bt.amount_cents, bt.transaction_date, bt.event_id],
        );
      }
    }
    await recordAudit(tx, user.familyId, user.userId, "income.match", input.occurrence_id, {
      bank_transaction_id: input.bank_transaction_id,
      financial_events_created: 0,
    });
    return { ok: true };
  });
}
