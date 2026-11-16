"use client";

import type { Data, MonthItem } from "../hooks/use-month-data.ts";
import { money } from "../lib/money.ts";
import { CategoryIcon } from "../family-categories";
import { brDate } from "../../src/domain/format.ts";
import type { Currency } from "../../src/domain/finance.ts";
import { FixedItemMeta } from "../fixed/fixed-item-meta";
import { StatusChip } from "../ds/status-chip";
import {
  fixedSubtitle,
  isLegacyFixed,
  isSeriesBill,
  shownCents,
} from "../fixed/fixed-status.ts";
import {
  itemStatusText,
  itemsInGroup,
  paidWithoutEntryCents,
  plannedTotal,
  type PLAN_GROUPS,
} from "./plan-model.ts";

export function PlanGroup({
  group,
  items,
  categories,
  events,
  currency,
  hidden,
  today,
  busy,
  reader,
  onCheck,
  onOpenItem,
  onAdd,
}: {
  group: (typeof PLAN_GROUPS)[number];
  items: MonthItem[];
  categories: Data["state"]["categories"];
  events: Data["state"]["events"];
  currency: Currency;
  hidden: boolean;
  today: string;
  busy: boolean;
  reader: boolean;
  onCheck: (item: MonthItem) => void;
  onOpenItem: (item: MonthItem) => void;
  onAdd: () => void;
}) {
  const groupItems = itemsInGroup(items, group.id);
  return (
    <section
      key={group.id}
      className={`family-plan-group group-${group.id} rounded-box border border-base-300 bg-base-100`}
      aria-label={group.title}
    >
      <div className="family-group-heading">
        <div>
          <h3>{group.title}</h3>
          <p>{group.description}</p>
        </div>
        <strong>
          {money(plannedTotal(groupItems).toString(), currency, hidden)}
          <small>
            previsto
            {groupItems.some((i) => i.planned_cents === null)
              ? " · parcial"
              : ""}
          </small>
        </strong>
      </div>
      <div className="family-list">
        {groupItems.map((i) => (
          <article
            key={i.id}
            className={
              "family-item " + (i.status === "done" ? "is-done" : "")
            }
          >
            <button
              className="family-check"
              disabled={busy || reader}
              aria-label={
                (i.status === "done" ? "Reabrir " : "Concluir ") + i.label
              }
              onClick={() => onCheck(i)}
            >
              {i.status === "done"
                ? "✓"
                : i.status === "partial"
                  ? "½"
                  : i.purpose === "income"
                    ? "↓"
                    : "○"}
            </button>
            <button className="family-item-body" onClick={() => onOpenItem(i)}>
              <strong>
                <span className="plan-category-icon">
                  <CategoryIcon
                    name={
                      categories.find((c) => c.id === i.category_id)?.name ??
                      i.label
                    }
                  />
                </span>
                {i.label}
              </strong>
              <span>
                {isSeriesBill(i)
                  ? fixedSubtitle(i, today, hidden)
                  : itemStatusText(i, today)}
                {i.funding && (
                  <span className="income-funding">
                    {i.funding.received_date
                      ? "Crédito no banco em " + brDate(i.funding.received_date)
                      : (i.funding.receipt_mode === "business_window"
                          ? "Janela aproximada até "
                          : "Recebimento previsto em ") +
                        brDate(i.funding.expected_date)}{" "}
                    · financia este mês. {i.funding.note}
                  </span>
                )}
              </span>
            </button>
            <strong className="family-amount">
              {money(
                isSeriesBill(i) ? shownCents(i) : i.planned_cents,
                currency,
                hidden,
              )}
            </strong>
            {isSeriesBill(i) && <FixedItemMeta item={i} hidden={hidden} />}
            {paidWithoutEntryCents(i) > 0n && (
              <div className="fixed-meta">
                <StatusChip label="Pago sem lançamento associado" />
                <span className="fixed-meta-note">
                  {money(paidWithoutEntryCents(i).toString(), currency, hidden)}
                </span>
              </div>
            )}
            {isLegacyFixed(i) && (
              <div className="fixed-meta">
                <StatusChip label="Fixa antiga" />
              </div>
            )}
            {i.derived && i.category_id && !hidden && (
              <details className="family-item-breakdown collapse collapse-arrow border border-base-300">
                <summary className="collapse-title flex items-center gap-2">Ver o que está incluído</summary>
                <ul>
                  {events
                    .filter(
                      (e) =>
                        e.category_id === i.category_id &&
                        e.currency === currency &&
                        ["expense", "fee", "card_purchase"].includes(e.kind),
                    )
                    .map((e) => (
                      <li key={e.id}>
                        <span>{e.description}</span>
                        <strong>
                          {money(
                            (-BigInt(e.amount_cents)).toString(),
                            currency,
                            hidden,
                          )}
                        </strong>
                      </li>
                    ))}
                </ul>
              </details>
            )}
          </article>
        ))}
        {!groupItems.length && (
          <p className="family-group-empty">
            {groupItems.length
              ? "Nenhum item neste filtro."
              : "Ainda não há itens planejados."}
          </p>
        )}
      </div>
      <button
        className="family-plan-add btn btn-ghost btn-sm"
        aria-label={group.action}
        disabled={busy || reader}
        onClick={onAdd}
      >
        ＋ {group.action}
      </button>
    </section>
  );
}
