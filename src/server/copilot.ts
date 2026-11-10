import type { Transaction } from "@electric-sql/pglite";
import { asUser, type Database } from "./db.ts";
import type { Identity } from "./auth.ts";
import { readProjection } from "./projection.ts";
import { listGoals, loadMovements } from "./reserves.ts";
import {
  readIncomeFlags,
  readOverdue,
  readSpendProfile,
  type OverdueItem,
} from "./copilot-reads.ts";
import { nextAction, type NextAction } from "../domain/next-action.ts";
import type { Overspent } from "../domain/next-action.ts";
import {
  firstTarget,
  immediateCapacity,
  moneyStatus,
  suggestAmount,
  type MoneyStatus,
} from "../domain/reserve-suggestion.ts";
import {
  cycleStatus,
  goalBalance,
  planProgress,
  type CycleStatus,
} from "../domain/reserve.ts";
import type { ConfidenceState } from "../domain/projection-confidence.ts";
import { breakdown, type Breakdown } from "../domain/copilot-breakdown.ts";

type Plan = {
  id: string;
  planned: bigint;
  separated: bigint;
  remaining: bigint;
  plan_date: string;
};
type CopilotGoal = {
  id: string;
  name: string;
  saved: bigint;
  verified: bigint;
  declared: bigint;
  location: "same_account" | "elsewhere" | null;
  version: number;
  plan: Plan | null;
  cycle: CycleStatus;
};
export type Copilot = {
  today: string;
  until: string;
  state: ConfidenceState;
  status: MoneyStatus;
  livre: bigint;
  margin: bigint;
  capacity: bigint | null;
  suggestion: bigint;
  target: bigint;
  goal: CopilotGoal | null;
  action: NextAction;
  overspent: Overspent[];
  overdue: OverdueItem[];
  breakdown: Breakdown;
};

type Wire<T> = T extends bigint
  ? string
  : T extends readonly (infer U)[]
    ? Wire<U>[]
    : T extends object
      ? { [K in keyof T]: Wire<T[K]> }
      : T;
export type CopilotWire = Wire<Copilot>;

function stringify(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(stringify);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, stringify(v)]),
    );
  return value;
}
export function toCopilotWire(copilot: Copilot): CopilotWire {
  return stringify(copilot) as CopilotWire;
}

async function readCurrentPlan(
  tx: Transaction,
  p: { familyId: string; goalId: string; today: string },
) {
  const row = (
    await tx.query<{ id: string; planned_cents: string; plan_date: string }>(
      `SELECT id,planned_cents::text,plan_date::text FROM reserve_plans
       WHERE household_id=$1 AND goal_id=$2 AND month=$3 AND superseded_by IS NULL`,
      [p.familyId, p.goalId, p.today.slice(0, 7) + "-01"],
    )
  ).rows[0];
  return row
    ? {
        id: row.id,
        planned_cents: BigInt(row.planned_cents),
        plan_date: row.plan_date,
      }
    : null;
}

export async function readCopilot(
  db: Database,
  user: Identity,
  opts: { today?: string } = {},
): Promise<Copilot> {
  const report = await readProjection(db, user, { ...opts, copilot: true });
  const { today, cushion: margin } = report;
  const active = (await listGoals(db, user)).find((g) => g.status === "active");
  const scope = { familyId: user.familyId, today };

  const extra = await asUser(db, user.userId, async (tx) => ({
    income: await readIncomeFlags(tx, scope),
    overdue: await readOverdue(tx, scope),
    spend: await readSpendProfile(tx, scope),
    movements: active ? await loadMovements(tx, user.familyId, active.id) : [],
    plan: active
      ? await readCurrentPlan(tx, { ...scope, goalId: active.id })
      : null,
  }));
  const { income, overdue, spend, movements } = extra;

  const balance = goalBalance(movements);
  const progress = extra.plan ? planProgress(extra.plan, movements) : null;
  const plan: Plan | null =
    extra.plan && progress
      ? { id: extra.plan.id, ...progress, plan_date: extra.plan.plan_date }
      : null;
  const cycle = cycleStatus({ plan: extra.plan, movements });

  const livre = report.shown ?? report.low.cons.cents - margin;
  const status = moneyStatus({ livre, margin });
  const capacity = immediateCapacity({
    state: report.state,
    shown: report.shown,
    incomeDetected: income.incomeDetected,
    receiptDueUndetected: income.receiptLate !== null,
  });
  const target = active
    ? BigInt(active.target_cents)
    : firstTarget({ weeklyTypical: spend.weeklyTypical });
  const suggestion = suggestAmount({ capacity, saved: balance.saved, target });

  const action = nextAction({
    state: report.state,
    gaps: report.gaps,
    status,
    overdue,
    overspent: spend.overspent,
    receiptLate: income.receiptLate,
    plan: plan && { remaining: plan.remaining, plan_date: plan.plan_date },
    cycle,
    incomeDetected: income.incomeDetected,
    suggestion,
    capacity,
    today,
    until: report.horizonEnd,
    declaredPending: balance.declared > 0n,
  });

  return {
    today,
    until: report.horizonEnd,
    state: report.state,
    status,
    livre,
    margin,
    capacity,
    suggestion,
    target,
    goal: active
      ? {
          id: active.id,
          name: active.name,
          ...balance,
          location: active.location as CopilotGoal["location"],
          version: active.version,
          plan,
          cycle,
        }
      : null,
    action,
    overspent: spend.overspent,
    overdue,
    breakdown: breakdown({
      today,
      sConf: report.sConf,
      flows: report.flows,
      low: report.low.cons,
      margin,
    }),
  };
}
