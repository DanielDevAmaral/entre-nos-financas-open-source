import {
  deleteNote,
  saveNote,
  setProtected,
} from "../../../src/server/context-notes.ts";
import {
  dismissSuggestion,
  restoreSuggestions,
} from "../../../src/server/dismissed-suggestions.ts";
import {
  createGoal,
  saveGoalLocation,
  updateGoal,
} from "../../../src/server/reserve-goal.ts";
import {
  savePlan,
  savePlanRange,
  saveEverydayWeekly,
  saveCopilotMargin,
} from "../../../src/server/reserves.ts";
import {
  addMovement,
  voidMovement,
} from "../../../src/server/reserve-movements.ts";
import { saveManualCard } from "../../../src/server/manual-cards.ts";
import { saveCardCycle } from "../../../src/server/card-cycle.ts";
import {
  analyzeBanks,
  configureIncome,
} from "../../../src/server/bank-analysis.ts";
import { confirmIncomeMatch } from "../../../src/server/income-sync.ts";
import {
  renewBank,
  saveBankCredentials,
  connectBank,
  mapBankAccount,
  pauseBank,
  syncBank,
  syncOwnBanks,
  reviewBankTransaction,
  reviewBankBatch,
} from "../../../src/server/banks.ts";
import { resolveAction } from "../../../src/server/chat-actions.ts";
import { saveItem, checkItem, copyMonth } from "../../../src/server/routine.ts";
import { saveRecurrenceDecision } from "../../../src/server/recurrences.ts";
import {
  createRecurrence,
  previewFromDate,
  applyFromDate,
  endRecurrence,
  setPaused,
} from "../../../src/server/recurrence-series.ts";
import { deleteRecurrence } from "../../../src/server/recurrence-delete.ts";
import {
  setAmountAll,
  setSince,
} from "../../../src/server/recurrence-period.ts";
import { linkEventToSeries } from "../../../src/server/recurrence-link.ts";
import { syncRecurrences } from "../../../src/server/recurrence-sync.ts";
import { convertLegacyItem } from "../../../src/server/recurrence-convert.ts";
import {
  parseMigrateIncomeInput,
  runIncomeMigration,
} from "../../../src/server/income-migration.ts";
import { createFromEvent } from "../../../src/server/recurrence-from-event.ts";
import {
  cancelOccurrence,
  moveCompetence,
  changeDueDate,
} from "../../../src/server/recurrence-occurrence.ts";
import {
  testPush,
  subscribePush,
  unsubscribePush,
} from "../../../src/server/notifications.ts";
import {
  prefillAndRecord,
  prepareOpenings,
  learnMerchantRule,
  assignEventCategory,
} from "../../../src/server/assisted.ts";
import { renameEvent, renameAccount } from "../../../src/server/rename.ts";
import { setMerchantAlias } from "../../../src/server/merchant-alias.ts";
import { cancelEvent, restoreEvent } from "../../../src/server/event-cancel.ts";
import { changeEventKind } from "../../../src/server/event-kind.ts";
import {
  createCategoryTag,
  renameCategoryTag,
  deleteCategoryTag,
  setBankTransactionTag,
} from "../../../src/server/category-tags.ts";
import { z } from "zod";
import { repairPendingFx } from "../../../src/server/pending.ts";
import { bodyJson, json } from "../../../src/server/http.ts";
import type { Handler } from "./shared.ts";
import { bodyWithoutToday } from "./shared.ts";

export const writeRoutes: Record<string, Handler> = {
  "POST cards/manual": async (db, user, request) =>
    json(await saveManualCard(db, user, await bodyJson(request))),
  "POST cards/cycle": async (db, user, request) =>
    json(await saveCardCycle(db, user, await bodyJson(request))),
  "POST banks/analyze": async (db, user) => json(await analyzeBanks(db, user)),
  "POST income/rule": async (db, user, request) =>
    json(await configureIncome(db, user, await bodyJson(request))),
  "POST income/match": async (db, user, request) =>
    json(await confirmIncomeMatch(db, user, await bodyJson(request))),
  "POST banks/credentials": async (db, user, request) =>
    json(await saveBankCredentials(db, user, await bodyJson(request))),
  "POST banks/connect": async (db, user, request) =>
    json(await connectBank(db, user, await bodyJson(request))),
  "POST banks/renew": async (db, user, request) =>
    json(await renewBank(db, user, await bodyJson(request))),
  "POST banks/map": async (db, user, request) =>
    json(await mapBankAccount(db, user, await bodyJson(request))),
  "POST banks/pause": async (db, user, request) =>
    json(await pauseBank(db, user, await bodyJson(request))),
  "POST banks/read": async (db, user, request) =>
    json(await syncBank(db, user, await bodyJson(request))),
  "POST banks/read-due": async (db, user) => json(await syncOwnBanks(db, user)),
  "POST banks/review": async (db, user, request) =>
    json(await reviewBankTransaction(db, user, await bodyJson(request))),
  "POST banks/review-batch": async (db, user, request) =>
    json(await reviewBankBatch(db, user, await bodyJson(request))),
  "POST banks/learn-category": async (db, user, request) =>
    json(await learnMerchantRule(db, user, await bodyJson(request))),
  "POST banks/tag": async (db, user, request) =>
    json(await setBankTransactionTag(db, user, await bodyJson(request))),
  "POST events/categorize": async (db, user, request) =>
    json(await assignEventCategory(db, user, await bodyJson(request))),
  "POST merchant-alias": async (db, user, request) =>
    json(await setMerchantAlias(db, user, await bodyJson(request))),
  "POST events/rename": async (db, user, request) =>
    json(await renameEvent(db, user, await bodyJson(request))),
  "POST events/cancel": async (db, user, request) =>
    json(await cancelEvent(db, user, await bodyJson(request))),
  "POST events/restore": async (db, user, request) =>
    json(await restoreEvent(db, user, await bodyJson(request))),
  "POST events/kind": async (db, user, request) =>
    json(await changeEventKind(db, user, await bodyJson(request))),
  "POST categories/tags": async (db, user, request) =>
    json(await createCategoryTag(db, user, await bodyJson(request))),
  "POST categories/tags/rename": async (db, user, request) =>
    json(await renameCategoryTag(db, user, await bodyJson(request))),
  "POST categories/tags/delete": async (db, user, request) =>
    json(await deleteCategoryTag(db, user, await bodyJson(request))),
  "POST accounts/rename": async (db, user, request) =>
    json(await renameAccount(db, user, await bodyJson(request))),
  "POST help/actions": async (db, user, request) =>
    json(await resolveAction(db, user, await bodyJson(request))),
  "POST recurrences/decision": async (db, user, request) =>
    json(await saveRecurrenceDecision(db, user, await bodyJson(request))),
  "POST future/dismiss": async (db, user, request) =>
    json(await dismissSuggestion(db, user, await bodyJson(request))),
  "POST future/dismissed/restore": async (db, user) =>
    json(await restoreSuggestions(db, user)),
  "POST family/context/note": async (db, user, request) =>
    json(await saveNote(db, user, await bodyJson(request))),
  "POST family/context/note/delete": async (db, user, request) =>
    json(await deleteNote(db, user, await bodyJson(request))),
  "POST family/context/protect": async (db, user, request) =>
    json(await setProtected(db, user, await bodyJson(request))),
  "POST reserves/plan": async (db, user, request) =>
    json(await savePlan(db, user, await bodyJson(request))),
  "POST reserves/plan-range": async (db, user, request) =>
    json(await savePlanRange(db, user, await bodyJson(request))),
  "POST reserves/movement": async (db, user, request) =>
    json(await addMovement(db, user, await bodyJson(request))),
  "POST reserves/void": async (db, user, request) =>
    json(await voidMovement(db, user, await bodyJson(request))),
  "POST reserves/everyday": async (db, user, request) =>
    json(await saveEverydayWeekly(db, user, await bodyJson(request))),
  "POST reserves/margin": async (db, user, request) =>
    json(await saveCopilotMargin(db, user, await bodyJson(request))),
  "POST reserves/location": async (db, user, request) =>
    json(await saveGoalLocation(db, user, await bodyJson(request))),
  "POST reserves/create": async (db, user, request) =>
    json(await createGoal(db, user, await bodyJson(request))),
  "POST reserves/update": async (db, user, request) =>
    json(await updateGoal(db, user, await bodyJson(request))),
  "POST routine/item": async (db, user, request) =>
    json(await saveItem(db, user, await bodyJson(request))),
  "POST routine/check": async (db, user, request) =>
    json(await checkItem(db, user, await bodyJson(request))),
  "POST routine/copy": async (db, user, request) =>
    json(await copyMonth(db, user, await bodyJson(request))),
  "POST recurrences/create": async (db, user, request) =>
    json(await createRecurrence(db, user, await bodyWithoutToday(request))),
  "POST recurrences/from-event": async (db, user, request) =>
    json(await createFromEvent(db, user, await bodyWithoutToday(request))),
  "POST recurrences/sync": async (db, user, request) =>
    json(await syncRecurrences(db, user, await bodyJson(request))),
  "POST recurrences/preview": async (db, user, request) =>
    json(await previewFromDate(db, user, await bodyJson(request))),
  "POST recurrences/apply": async (db, user, request) =>
    json(await applyFromDate(db, user, await bodyWithoutToday(request))),
  "POST recurrences/end": async (db, user, request) =>
    json(await endRecurrence(db, user, await bodyJson(request))),
  "POST recurrences/delete": async (db, user, request) =>
    json(await deleteRecurrence(db, user, await bodyJson(request))),
  "POST recurrences/since": async (db, user, request) =>
    json(await setSince(db, user, await bodyWithoutToday(request))),
  "POST recurrences/amount-all": async (db, user, request) =>
    json(await setAmountAll(db, user, await bodyJson(request))),
  "POST recurrences/link-event": async (db, user, request) =>
    json(await linkEventToSeries(db, user, await bodyJson(request))),
  "POST recurrences/pause": async (db, user, request) =>
    json(await setPaused(db, user, await bodyJson(request))),
  "POST recurrences/cancel": async (db, user, request) =>
    json(await cancelOccurrence(db, user, await bodyJson(request))),
  "POST recurrences/move": async (db, user, request) =>
    json(await moveCompetence(db, user, await bodyJson(request))),
  "POST recurrences/due": async (db, user, request) =>
    json(await changeDueDate(db, user, await bodyJson(request))),
  "POST recurrences/migrate-income": async (db, user, request) =>
    json(
      await runIncomeMigration(
        db,
        user,
        parseMigrateIncomeInput(await bodyJson(request)),
      ),
    ),
  "POST recurrences/convert": async (db, user, request) =>
    json(await convertLegacyItem(db, user, await bodyWithoutToday(request))),
  "POST notifications/subscribe": async (db, user, request) =>
    json(await subscribePush(db, user, await bodyJson(request))),
  "POST notifications/test": async (db, user, request) =>
    json(await testPush(db, user, await bodyJson(request))),
  "POST notifications/unsubscribe": async (db, user, request) =>
    json(await unsubscribePush(db, user, await bodyJson(request))),
  "POST accounts/prepare-openings": async (db, user, request) => {
    await bodyJson(request);
    return json(await prepareOpenings(db, user));
  },
  "POST pending/assisted": async (db, user, request) => {
    const input = z
      .object({ record: z.boolean() })
      .strict()
      .parse(await bodyJson(request));
    await repairPendingFx(db, user);
    return json(await prefillAndRecord(db, user, input.record));
  },
  "POST pending/prepare": async (db, user) =>
    json(await repairPendingFx(db, user)),
};
