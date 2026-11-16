const reads = new Set([
  "admin/families",
  "auth/status",
  "banks",
  "banks/investments",
  "banks/transactions",
  "banks/transactions/remote",
  "investments",
  "cards/projection",
  "family/month",
  "family/projection",
  "family/copilot",
  "family/copilot/usual",
  "family/future",
  "family/insights",
  "budgets/reference",
  "recurrences",
  "recurrences/overview",  "reserves",
  "routine",
  "routine/candidates",
  "notifications",
  "state",
  "members",
  "export",
  "export/family",
  "profile/preferences",
  "profile/photo",
  "help/status",
  "help/conversations",
  "cron/reminders",
]);
const writes = new Set([
  "admin/families",
  "auth/setup",
  "auth/login",
  "auth/logout",
  "auth/password",
  "auth/dev-reset",
  "profile/preferences",
  "profile/onboarding",
  "help",
  "help/conversations",
  "help/conversations/open",
  "help/conversations/send",
  "help/actions",
  "cards/manual",
  "cards/cycle",
  "banks/analyze",
  "income/rule",
  "banks/credentials",
  "banks/connect",
  "banks/renew",
  "banks/map",
  "banks/pause",
  "banks/read",
  "banks/read-due",
  "banks/review",
  "banks/review-batch",
  "banks/learn-category",
  "events/categorize",
  "reserves/plan",
  "reserves/plan-range",
  "reserves/movement",
  "reserves/void",
  "reserves/everyday",
  "reserves/margin",
  "reserves/create",
  "reserves/update",
  "recurrences/decision",
  "recurrences/create",
  "recurrences/from-event",
  "recurrences/sync",
  "recurrences/preview",
  "recurrences/apply",
  "recurrences/end",
  "recurrences/since",
  "recurrences/amount-all",
  "recurrences/link-event",
  "recurrences/pause",
  "recurrences/cancel",
  "recurrences/move",
  "recurrences/due",
  "recurrences/convert",
  "recurrences/migrate-income",  "reserves/location",
  "routine/item",
  "routine/check",
  "routine/copy",
  "notifications/subscribe",
  "notifications/test",
  "notifications/unsubscribe",
  "accounts/prepare-openings",
  "planning/import",
  "pending/assisted",
  "pending/prepare",
  "accounts",
  "accounts/opening",
  "categories",
  "categories/fixed",
  "budgets",
  "events",
  "members",
  "imports/preview",
]);
export function allowedMethods(route: string): string[] {
  const methods: string[] = [];
  if (reads.has(route) || /^imports\/[a-f0-9-]{36}$/i.test(route))
    methods.push("GET");
  if (
    writes.has(route) ||
    /^imports\/[a-f0-9-]{36}\/(review|account|confirm)$/i.test(route)
  )
    methods.push("POST");
  return methods;
}
export function logSecurity(
  event:
    | "rate_limited"
    | "login_failed"
    | "login_ok"
    | "input_rejected"
    | "access_rejected"
    | "internal_error",
  requestId: string,
  status: number,
) {
  // Deliberately excludes credentials, IP, email, body, URL/query and financial data.
  console.warn(
    JSON.stringify({ event: "security." + event, requestId, status }),
  );
}
