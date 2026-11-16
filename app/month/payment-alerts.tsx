"use client";

import type { Data, MonthItem } from "../hooks/use-month-data.ts";
import { money } from "../lib/money.ts";
import { brDate } from "../../src/domain/format.ts";
import type { Currency } from "../../src/domain/finance.ts";
import type { paymentReminders } from "../../src/domain/reminders.ts";

export function PaymentAlerts({
  cards,
  reminders,
  items,
  currency,
  hidden,
  onConfigureAlarms,
  onReviewCard,
  onOpenItem,
}: {
  cards: Data["cards"];
  reminders: ReturnType<typeof paymentReminders>;
  items: MonthItem[];
  currency: Currency;
  hidden: boolean;
  onConfigureAlarms: () => void;
  onReviewCard: (localAccountId: string) => void;
  onOpenItem: (item: MonthItem) => void;
}) {
  return (
    <section
      className="family-card payment-alerts rounded-box border border-base-300 bg-base-100"
      aria-label="Alarmes e vencimentos"
    >
      <div className="family-section">
        <h2>Alarmes e vencimentos</h2>
        <button type="button" className="btn btn-soft btn-sm" onClick={onConfigureAlarms}>
          Configurar alarmes
        </button>
      </div>
      <p className="fine">
        Avisos no app e, com sua permissão, no iPhone. Nenhum pagamento é feito
        automaticamente.
      </p>
      {cards
        .filter(
          (c) =>
            c.manual_bill &&
            !c.manual_bill.paid &&
            BigInt(c.manual_bill.amount_cents) > 0n,
        )
        .map((c) => (
          <a
            className="payment-alert"
            key={"manual-" + c.id}
            href={"#card-" + c.local_account_id}
          >
            <span>
              <strong>{c.name}</strong>
              <small>
                Fatura informada · vence {brDate(c.manual_bill!.due_date)}
              </small>
            </span>
            <span>
              {money(c.manual_bill!.amount_cents, currency, hidden)}
              <small>em aberto</small>
            </span>
          </a>
        ))}
      {cards
        .filter((c) => c.projection && !c.projection.needs_review)
        .map((c) => (
          <button
            type="button"
            className="payment-alert"
            key={"card-cycle-" + c.id}
            onClick={() => onReviewCard(c.local_account_id)}
          >
            <span>
              <strong>{c.name}</strong>
              <small>
                Conferir fatura · vencimento informado:{" "}
                {brDate(c.projection!.due_date)}
              </small>
            </span>
            <span>
              {money(c.projection!.total_cents, currency, hidden)}
              <small>estimativa</small>
            </span>
          </button>
        ))}
      {reminders.dated.slice(0, 3).map((r) => (
        <button
          type="button"
          className={"payment-alert alert-" + r.urgency}
          key={r.id}
          onClick={() => onOpenItem(items.find((i) => i.id === r.id)!)}
        >
          <span>
            <strong>{r.label}</strong>
            <small>
              {r.urgency === "overdue"
                ? "Em atraso"
                : r.urgency === "today"
                  ? "Vence hoje"
                  : "Vence em " + brDate(r.due_date!)}
            </small>
          </span>
          <span>{money(r.remaining_cents, currency, hidden)}</span>
        </button>
      ))}
      {!reminders.dated.length && (
        <p className="fine">
          Nenhuma conta em aberto com vencimento definido neste mês.
        </p>
      )}
      {!!reminders.missingDates.length && (
        <details className="collapse collapse-arrow border border-base-300">
          <summary className="collapse-title flex items-center gap-2">
            {reminders.missingDates.length} conta(s) sem vencimento — definir
            para receber alarmes
          </summary>
          {reminders.missingDates.map((r) => (
            <button
              type="button"
              className="payment-alert"
              key={r.id}
              onClick={() => onOpenItem(items.find((i) => i.id === r.id)!)}
            >
              {r.label}
              <span>Definir data</span>
            </button>
          ))}
        </details>
      )}
    </section>
  );
}
