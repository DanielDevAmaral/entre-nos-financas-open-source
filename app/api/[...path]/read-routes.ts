import { readCopilot, toCopilotWire } from "../../../src/server/copilot.ts";
import { readFuture, toFutureWire } from "../../../src/server/future-plan.ts";
import { listContext } from "../../../src/server/context-notes.ts";
import { listDismissed } from "../../../src/server/dismissed-suggestions.ts";
import { readReserves } from "../../../src/server/reserve-goal.ts";
import { readCards, readCardProjection } from "../../../src/server/cards.ts";
import {
  compareRemoteTransactions,
  listBankTransactions,
  type BankTransactionsFilters,
} from "../../../src/server/bank-transactions.ts";
import { readBanks } from "../../../src/server/banks.ts";
import { readBankInvestments } from "../../../src/server/bank-investments.ts";
import { readInvestments } from "../../../src/server/future.ts";
import { readRoutine } from "../../../src/server/routine.ts";
import {
  readProjectionMonth,
  readUsualAudit,
} from "../../../src/server/projection.ts";
import { readRecurringAccounts } from "../../../src/server/recurrences.ts";
import {
  readCategorySpend,
  readInsights,
} from "../../../src/server/insights.ts";
import { readBudgetReference } from "../../../src/server/budget-reference.ts";
import { searchCandidates } from "../../../src/server/recurrence-match.ts";
import { readFixedOverview } from "../../../src/server/recurrence-overview.ts";
import { pushStatus } from "../../../src/server/notifications.ts";
import { readMerchantAlias } from "../../../src/server/merchant-alias.ts";
import { z } from "zod";
import { readState } from "../../../src/server/state.ts";
import { json } from "../../../src/server/http.ts";
import { dateOnly } from "../../../src/domain/finance.ts";
import type { Handler } from "./shared.ts";
import { currency } from "./shared.ts";

export const readRoutes: Record<string, Handler> = {
  "GET banks": async (db, user, request, url) =>
    json(
      await readBanks(
        db,
        user,
        Number(url.searchParams.get("offset") || 0),
        url.searchParams.get("group") || "",
        url.searchParams.get("account") || "",
      ),
    ),
  "GET banks/transactions/remote": async (db, user, request, url) =>
    json(
      await compareRemoteTransactions(db, user, {
        account: url.searchParams.get("account") || "",
        from: url.searchParams.get("from") || null,
      }),
    ),
  "GET banks/transactions": async (db, user, request, url) =>
    json(
      await listBankTransactions(db, user, {
        offset: Number(url.searchParams.get("offset") || 0),
        account: url.searchParams.get("account") || null,
        month: url.searchParams.get("month") || null,
        status: (url.searchParams.get("status") ||
          null) as BankTransactionsFilters["status"],
      }),
    ),
  "GET banks/investments": async (db, user, request, url) =>
    json(
      await readBankInvestments(db, user, { id: url.searchParams.get("id") }),
    ),
  "GET merchant-alias": async (db, user, request) =>
    json(
      await readMerchantAlias(
        db,
        user,
        new URL(request.url).searchParams.get("movement_id"),
      ),
    ),
  "GET investments": async (db, user, request, url) =>
    json(
      await readInvestments(
        db,
        user,
        z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .parse(url.searchParams.get("month")),
      ),
    ),
  "GET cards/projection": async (db, user, request, url) =>
    json(
      await readCardProjection(
        db,
        user,
        z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .parse(url.searchParams.get("month")),
      ),
    ),
  "GET family/month": async (db, user, request, url) => {
    const month = z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .parse(url.searchParams.get("month"));
    const curr = currency.parse(url.searchParams.get("currency") || "BRL");
    dateOnly(month + "-01");
    const [state, routine, cards] = await Promise.all([
      readState(db, user, month + "-01", curr, undefined, undefined, false),
      readRoutine(db, user, month),
      readCards(db, user, month),
    ]);
    return json({ state, routine, cards });
  },
  "GET family/projection": async (db, user, request, url) => {
    const month = z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional()
      .parse(url.searchParams.get("month") ?? undefined);
    return json(await readProjectionMonth(db, user, month));
  },
  "GET recurrences": async (db, user) =>
    json(await readRecurringAccounts(db, user)),
  "GET family/insights": async (db, user, request, url) => {
    const month = z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional()
      .parse(url.searchParams.get("month") ?? undefined);
    return json(await readInsights(db, user, { month }));
  },
  "GET family/spend-by-category": async (db, user, request, url) => {
    const { month } = z
      .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) })
      .strict()
      .parse({ month: url.searchParams.get("month") });
    return json(await readCategorySpend(db, user, month));
  },
  "GET budgets/reference": async (db, user, request, url) => {
    const input = z
      .object({
        category_id: z.uuid(),
        month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
      })
      .strict()
      .parse({
        category_id: url.searchParams.get("category"),
        month: url.searchParams.get("month"),
      });
    return json(await readBudgetReference(db, user, input));
  },
  "GET family/copilot/usual": async (db, user) =>
    json(await readUsualAudit(db, user)),
  "GET family/copilot": async (db, user) =>
    json(toCopilotWire(await readCopilot(db, user))),
  "GET family/future": async (db, user, request, url) =>
    json(
      toFutureWire(
        await readFuture(db, user, {
          months: url.searchParams.has("months")
            ? Number(url.searchParams.get("months"))
            : undefined,
        }),
      ),
    ),
  "GET future/dismissed": async (db, user) =>
    json(await listDismissed(db, user)),
  "GET family/context": async (db, user, request, url) => {
    const month = z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional()
      .parse(url.searchParams.get("month") ?? undefined);
    return json(await listContext(db, user, { month }));
  },
  "GET reserves": async (db, user) => json(await readReserves(db, user)),
  "GET routine": async (db, user, request, url) =>
    json(
      await readRoutine(
        db,
        user,
        z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .parse(url.searchParams.get("month")),
      ),
    ),
  "GET routine/candidates": async (db, user, request, url) =>
    json(
      await searchCandidates(db, user, {
        item_id: url.searchParams.get("item"),
        q: url.searchParams.get("q") || undefined,
        from: url.searchParams.get("from") || undefined,
        to: url.searchParams.get("to") || undefined,
      }),
    ),
  "GET recurrences/overview": async (db, user, request, url) =>
    json(
      await readFixedOverview(db, user, {
        month: url.searchParams.get("month") ?? undefined,
      }),
    ),
  "GET notifications": async (db, user) => json(await pushStatus(db, user)),
  "GET state": async (db, user, request, url) => {
    const month =
      z
        .string()
        .regex(/^\d{4}-\d{2}$/)
        .parse(url.searchParams.get("month")) + "-01";
    dateOnly(month);
    const curr = currency.parse(url.searchParams.get("currency") || "BRL");
    const account = url.searchParams.get("account")
      ? z.uuid().parse(url.searchParams.get("account"))
      : undefined;
    const category = url.searchParams.get("category")
      ? z.uuid().parse(url.searchParams.get("category"))
      : undefined;
    return json(await readState(db, user, month, curr, account, category));
  },
};
