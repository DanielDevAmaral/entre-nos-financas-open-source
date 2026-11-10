import { z } from "zod";
import { asUser, recordAudit, type Database } from "./db.ts";
import type { Identity } from "./auth.ts";
import { UserError } from "./imports.ts";
import { canWrite, ensureFirstGoal, listGoals } from "./reserves.ts";

const locationSchema = z
  .object({
    goal_id: z.uuid(),
    location: z.enum(["same_account", "elsewhere"]),
    version: z.number().int().min(1),
  })
  .strict();

export async function readReserves(db: Database, user: Identity) {
  if (user.role !== "reader")
    await asUser(db, user.userId, (tx) => ensureFirstGoal(tx, { user }));
  return listGoals(db, user);
}

export async function saveGoalLocation(
  db: Database,
  user: Identity,
  raw: unknown,
) {
  canWrite(user);
  const input = locationSchema.parse(raw);
  return asUser(db, user.userId, async (tx) => {
    const updated = await tx.query<{ version: number }>(
      `UPDATE goals SET location=$1,version=version+1,updated_at=now()
       WHERE id=$2 AND household_id=$3 AND version=$4 RETURNING version`,
      [input.location, input.goal_id, user.familyId, input.version],
    );
    if (!updated.rows.length) {
      const exists = await tx.query(
        "SELECT 1 FROM goals WHERE id=$1 AND household_id=$2",
        [input.goal_id, user.familyId],
      );
      throw new UserError(
        exists.rows.length
          ? "O objetivo mudou no outro aparelho. Atualize antes de salvar."
          : "Objetivo não encontrado.",
      );
    }
    await recordAudit(
      tx,
      user.familyId,
      user.userId,
      "reserve.location",
      input.goal_id,
      { location: input.location },
    );
    return { version: updated.rows[0].version };
  });
}
