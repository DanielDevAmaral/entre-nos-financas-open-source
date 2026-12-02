import { NextResponse } from "next/server.js";
import { asUser } from "../../../src/server/db.ts";
import { csvCell, json } from "../../../src/server/http.ts";
import { plainMoney, brDate } from "../../../src/domain/format.ts";
import type { Handler } from "./shared.ts";

export const exportRoutes: Record<string, Handler> = {
  "GET export": async (db, user) => {
    const data = await asUser(db, user.userId, (tx) =>
      tx.query<Record<string, string>>(
        "SELECT transaction_date::text,description,amount_cents::text,currency,kind,id FROM economic_events WHERE household_id=$1 ORDER BY transaction_date",
        [user.familyId],
      ),
    );
    const headings = ["data", "descricao", "valor", "moeda", "tipo", "id"];
    const csv =
      "\ufeff" +
      [
        headings.map(csvCell).join(";"),
        ...data.rows.map((r) =>
          [
            csvCell(brDate(r.transaction_date)),
            csvCell(r.description),
            '"' + plainMoney(r.amount_cents) + '"',
            csvCell(r.currency),
            csvCell(r.kind),
            csvCell(r.id),
          ].join(";"),
        ),
      ].join("\r\n");
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="transacoes.csv"',
        "Cache-Control": "no-store",
      },
    });
  },
  "GET export/family": async (db, user) => {
    if (user.role !== "owner")
      return json(
        { error: "Exportação completa restrita ao proprietário." },
        403,
      );
    const tables = [
      "accounts",
      "categories",
      "source_files",
      "import_batches",
      "staged_transactions",
      "economic_events",
      "ledger_entries",
      "event_sources",
      "budgets",
      "audit_events",
      "planning_sources",
      "planning_lines",
      "monthly_items",
      "merchant_rules",
      "operation_keys",
      "bank_connections",
      "bank_accounts",
      "bank_transactions",
      "bank_card_bills",
      "card_cycles",
      "card_cycle_versions",
      "manual_card_settings",
      "manual_card_bills",
    ];
    const data = await asUser(db, user.userId, async (tx) => {
      const result: Record<string, unknown> = {
        schema_version: 15,
        household_id: user.familyId,
      };
      for (const table of tables)
        result[table] = (
          await tx.query(`SELECT * FROM ${table} WHERE household_id=$1`, [
            user.familyId,
          ])
        ).rows;
      return result;
    });
    const response = json(data);
    response.headers.set(
      "Content-Disposition",
      'attachment; filename="dados-familia.json"',
    );
    return response;
  },
};
