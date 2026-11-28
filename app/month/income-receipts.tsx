"use client";
import { brDate } from "../../src/domain/format.ts";
import { Button } from "../ds/button.tsx";
import { Icon } from "../ds/icon.tsx";
import { Panel } from "../ds/panel.tsx";
import { StatusChip } from "../ds/status-chip.tsx";
import type { Action } from "../hooks/use-action.ts";
import { monthCache, type Data } from "../hooks/use-month-data.ts";
import { api } from "../lib/api.ts";
import { money } from "../lib/money.ts";

export type IncomeReceipt = Data["routine"]["income_receipts"][number];

/**
 * Seletor compacto para conferir ou escolher o crédito de um recebimento
 * recorrente dentro de Plano do mês → Entradas.
 */
export function IncomeReceiptPicker({
  receipt,
  inline = false,
  hidden,
  busy,
  reader,
  action,
  onOpenRules,
  onOpenMonth,
  onReload,
}: {
  receipt: IncomeReceipt;
  inline?: boolean;
  hidden: boolean;
  busy: boolean;
  reader: boolean;
  action: Action;
  onOpenRules: () => void;
  onOpenMonth: (month: string) => void;
  onReload: () => Promise<void>;
}) {
  const budgetLabel = `${receipt.budget_month.slice(5, 7)}/${receipt.budget_month.slice(0, 4)}`;
  const budgetMonthKey = receipt.budget_month.slice(0, 7);
  const multiple = receipt.candidates.length > 1;

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface-2/40 p-3">
      {!inline && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="text-sm font-medium text-ink">
            {receipt.same_month
              ? receipt.label
              : `${receipt.label} · entra no plano de ${budgetLabel}`}
          </strong>
          <span className="text-xs text-muted">
            Previsto para {brDate(receipt.expected_date)}
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <StatusChip
          tone="warn"
          label={multiple ? "Escolher crédito" : "Conferir"}
        />
        {inline && (
          <span className="text-xs text-muted">
            Previsto para {brDate(receipt.expected_date)}
          </span>
        )}
      </div>

      <p className="ds-caption m-0">
        {multiple
          ? "Mais de um crédito compatível no extrato — escolha qual corresponde a este recebimento (o saldo da conta já considera tudo o que entrou)."
          : receipt.note}
        {!inline && !receipt.same_month
          ? ` Pela regra configurada, este valor financia o plano de ${budgetLabel}.`
          : ""}
      </p>

      {receipt.candidates.length > 0 && (
        <ul className="m-0 flex flex-col divide-y divide-border rounded-xl border border-border bg-surface p-0 list-none">
          {receipt.candidates.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">
                  {c.description}
                </span>
                <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-muted">
                  <span>{brDate(c.transaction_date)}</span>
                  {c.event_id ? (
                    <StatusChip tone="ok" label="No extrato" />
                  ) : null}
                </span>
              </span>

              <span className="flex shrink-0 items-center gap-2.5">
                <strong className="font-numeric text-sm font-semibold whitespace-nowrap tabular-nums text-ink">
                  {money(c.amount_cents, "BRL", hidden)}
                </strong>
                {!reader && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      void action.work(async () => {
                        await api("income/match", {
                          occurrence_id: receipt.occurrence_id,
                          bank_transaction_id: c.id,
                        });
                        monthCache.markStale();
                        await onReload();
                      }, "Recebimento confirmado.")
                    }
                  >
                    {multiple ? "Escolher" : "Confirmar"}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="quiet" size="sm" onClick={onOpenRules}>
          Ver regra em Bancos
        </Button>
        {!inline && !receipt.same_month && (
          <Button
            variant="quiet"
            size="sm"
            onClick={() => onOpenMonth(budgetMonthKey)}
          >
            Abrir {budgetLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Cards de recebimentos recorrentes: mantido exportado para reutilização,
 * com escolha de crédito, estado realizado e vínculo com o mês financiado.
 */
export function IncomeReceipts({
  receipts,
  hidden,
  busy,
  reader,
  action,
  onOpenRules,
  onOpenMonth,
  onReload,
}: {
  receipts: IncomeReceipt[];
  hidden: boolean;
  busy: boolean;
  reader: boolean;
  action: Action;
  onOpenRules: () => void;
  onOpenMonth: (month: string) => void;
  onReload: () => Promise<void>;
}) {
  if (!receipts.length) return null;

  return (
    <>
      {receipts.map((r) => {
        const budgetLabel = `${r.budget_month.slice(5, 7)}/${r.budget_month.slice(0, 4)}`;
        const budgetMonthKey = r.budget_month.slice(0, 7);
        const settled =
          r.item_status === "done" ||
          r.item_event_id !== null ||
          r.state === "detected";

        if (!settled && r.state === "review") {
          return (
            <Panel key={r.occurrence_id} className="mb-0">
              <IncomeReceiptPicker
                receipt={r}
                hidden={hidden}
                busy={busy}
                reader={reader}
                action={action}
                onOpenRules={onOpenRules}
                onOpenMonth={onOpenMonth}
                onReload={onReload}
              />
            </Panel>
          );
        }

        if (settled && !r.same_month) {
          const paidDate = r.received_date ?? r.item_paid_date;
          const paidCents =
            r.amount_cents ?? r.item_paid_cents ?? r.expected_cents;

          return (
            <div
              key={r.occurrence_id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ok-bg text-ok">
                  <Icon name="check" size={14} />
                </span>
                <strong className="font-medium text-ink">{r.label}</strong>
                <span className="text-xs text-muted">
                  {paidDate
                    ? `Recebido em ${brDate(paidDate)} · ${money(paidCents, "BRL", hidden)}`
                    : `Recebimento registrado · ${money(paidCents, "BRL", hidden)}`}{" "}
                  · entra no plano de {budgetLabel}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <Button variant="quiet" size="sm" onClick={onOpenRules}>
                  Ver regra
                </Button>
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => onOpenMonth(budgetMonthKey)}
                >
                  Abrir {budgetLabel}
                </Button>
              </div>
            </div>
          );
        }

        if (!settled && r.state === "planned" && !r.same_month) {
          return (
            <Panel
              key={r.occurrence_id}
              title={`${r.label} · entra no plano de ${budgetLabel}`}
              className="mb-0"
            >
              <p className="ds-caption">
                Recebimento previsto em {brDate(r.expected_date)}. Pela regra de
                entrada recorrente, o valor do fim do mês financia o orçamento de{" "}
                {budgetLabel}.
              </p>
              <div>
                <Button variant="quiet" size="sm" onClick={onOpenRules}>
                  Ver regra em Bancos
                </Button>
              </div>
            </Panel>
          );
        }

        return null;
      })}
    </>
  );
}
