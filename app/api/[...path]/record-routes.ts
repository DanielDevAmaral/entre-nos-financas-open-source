import { createManualEvent } from "../../../src/server/manual.ts";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { asUser, recordAudit } from "../../../src/server/db.ts";
import { hashPassword } from "../../../src/server/auth.ts";
import {
  accountFor,
  UserError,
  refreshReconciliations,
} from "../../../src/server/imports.ts";
import { bodyJson, json } from "../../../src/server/http.ts";
import { cents, dateOnly } from "../../../src/domain/finance.ts";
import type { Handler } from "./shared.ts";
import { authSchema, text, currency } from "./shared.ts";

export const recordRoutes: Record<string, Handler> = {
  "POST accounts": async (db, user, request) => {
    const input = z
      .object({
        name: text,
        institution: text,
        currency,
        kind: z.enum(["checking", "card", "investment", "benefit"]),
        opening: z.string().max(30).optional(),
        opening_date: z.string().optional(),
      })
      .strict()
      .parse(await bodyJson(request));
    const amount = input.opening?.trim()
      ? cents(input.opening).toString()
      : null;
    const day = input.opening_date ? dateOnly(input.opening_date) : null;
    if ((amount === null) !== (day === null))
      throw new UserError(
        "Informe juntos o saldo e sua data de referência, ou deixe ambos vazios.",
      );
    const id = randomUUID();
    await asUser(db, user.userId, async (tx) => {
      await tx.query(
        "INSERT INTO accounts(id,household_id,name,institution,currency,kind,opening_cents,opening_date,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
        [
          id,
          user.familyId,
          input.name,
          input.institution,
          input.currency,
          input.kind,
          amount,
          day,
          user.userId,
        ],
      );
      await recordAudit(tx, user.familyId, user.userId, "account.create", id);
    });
    return json({ id });
  },
  "POST accounts/opening": async (db, user, request) => {
    const input = z
      .object({ id: z.uuid(), opening: z.string(), date: z.string() })
      .strict()
      .parse(await bodyJson(request));
    const amount = cents(input.opening).toString(),
      day = dateOnly(input.date);
    await asUser(db, user.userId, async (tx) => {
      const account = await accountFor(tx, user.familyId, input.id);
      if (account.opening_cents !== null)
        throw new UserError(
          "A abertura já está registrada. Alteração exige conciliação específica e não é automática.",
        );
      const earlier = await tx.query(
        "SELECT 1 FROM ledger_entries l JOIN economic_events e ON e.id=l.event_id WHERE l.account_id=$1 AND e.transaction_date<=$2 LIMIT 1",
        [input.id, day],
      );
      if (earlier.rows.length)
        throw new UserError(
          "A abertura deve ser anterior a todos os movimentos já confirmados.",
        );
      await tx.query(
        "UPDATE accounts SET opening_cents=$1,opening_date=$2 WHERE id=$3",
        [amount, day, input.id],
      );
      await recordAudit(
        tx,
        user.familyId,
        user.userId,
        "account.opening",
        input.id,
      );
      await refreshReconciliations(tx, user.familyId);
    });
    return json({ ok: true });
  },
  "POST categories": async (db, user, request) => {
    const input = z
      .object({
        id: z.uuid().optional(),
        name: text,
        essential: z.boolean().default(false),
      })
      .strict()
      .parse(await bodyJson(request));
    const id = input.id || randomUUID();
    await asUser(db, user.userId, async (tx) => {
      const duplicate = await tx.query(
        "SELECT 1 FROM categories WHERE household_id=$1 AND name=$2 AND id<>$3",
        [user.familyId, input.name, id],
      );
      if (duplicate.rows.length)
        throw new UserError("Já existe uma categoria com esse nome.");
      if (input.id) {
        const result = await tx.query(
          "UPDATE categories SET name=$1,essential=$2 WHERE id=$3 AND household_id=$4 RETURNING id",
          [input.name, input.essential, id, user.familyId],
        );
        if (!result.rows.length) throw new UserError("Categoria indisponível.");
      } else
        await tx.query(
          "INSERT INTO categories(id,household_id,name,essential) VALUES($1,$2,$3,$4)",
          [id, user.familyId, input.name, input.essential],
        );
      await recordAudit(tx, user.familyId, user.userId, "category.save", id);
    });
    return json({ id });
  },
  "POST categories/fixed": async (db, user, request) => {
    if (!["owner", "editor"].includes(user.role))
      throw new UserError("Seu acesso é somente para leitura.");
    const input = z
      .object({ id: z.uuid(), fixed: z.boolean() })
      .strict()
      .parse(await bodyJson(request));
    await asUser(db, user.userId, async (tx) => {
      const result = await tx.query(
        "UPDATE categories SET fixed=$1 WHERE id=$2 AND household_id=$3 RETURNING id",
        [input.fixed, input.id, user.familyId],
      );
      if (!result.rows.length) throw new UserError("Categoria indisponível.");
      await recordAudit(
        tx,
        user.familyId,
        user.userId,
        "category.fixed",
        input.id,
        {
          fixed: input.fixed,
        },
      );
    });
    return json({ ok: true });
  },
  "POST budgets": async (db, user, request) => {
    const input = z
      .object({
        category_id: z.uuid(),
        month: z.string().regex(/^\d{4}-\d{2}$/),
        currency,
        planned: z.string().nullable(),
      })
      .strict()
      .parse(await bodyJson(request));
    // planned null = "sem teto a partir deste mês".
    const amount = input.planned === null ? null : cents(input.planned);
    if (amount !== null && amount < 0n)
      throw new UserError("Orçamento não pode ser negativo.");
    await asUser(db, user.userId, async (tx) => {
      await tx.query(
        "INSERT INTO budgets(household_id,category_id,month,currency,planned_cents) VALUES($1,$2,$3,$4,$5) ON CONFLICT(household_id,category_id,month,currency) DO UPDATE SET planned_cents=EXCLUDED.planned_cents",
        [
          user.familyId,
          input.category_id,
          dateOnly(input.month + "-01"),
          input.currency,
          amount === null ? null : amount.toString(),
        ],
      );
      await recordAudit(
        tx,
        user.familyId,
        user.userId,
        "budget.save",
        input.category_id,
        { month: input.month, open: amount === null },
      );
    });
    return json({ ok: true });
  },
  "POST events": async (db, user, request) =>
    json({
      id: await createManualEvent(db, user, await bodyJson(request)),
    }),
  "GET members": async (db, user) => {
    const members = (
      await db.query(
        "SELECT u.name,u.email,m.role FROM members m JOIN users u ON u.id=m.user_id WHERE m.household_id=$1",
        [user.familyId],
      )
    ).rows;
    return json({ members });
  },
  "POST members": async (db, user, request) => {
    if (user.role !== "owner")
      return json(
        { error: "Somente o proprietário pode adicionar a segunda pessoa." },
        403,
      );
    const input = authSchema
      .extend({ name: text, role: z.enum(["editor", "reader"]) })
      .parse(await bodyJson(request));
    const hash = await hashPassword(input.password);
    await db.transaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        user.familyId + "members",
      ]);
      const owner = await tx.query(
        "SELECT 1 FROM members WHERE user_id=$1 AND household_id=$2 AND role='owner'",
        [user.userId, user.familyId],
      );
      if (!owner.rows.length) throw new UserError("Permissão insuficiente.");
      const count = (
        await tx.query<{ count: number }>(
          "SELECT count(*)::integer AS count FROM members WHERE household_id=$1",
          [user.familyId],
        )
      ).rows[0].count;
      if (count >= 2)
        throw new UserError(
          "Esta versão local permite duas pessoas por família.",
        );
      const id = randomUUID();
      await tx.query(
        "INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,$3,$4)",
        [id, input.email.toLowerCase(), input.name, hash],
      );
      await tx.query(
        "INSERT INTO members(household_id,user_id,role) VALUES($1,$2,$3)",
        [user.familyId, id, input.role],
      );
    });
    return json({ ok: true });
  },
};
