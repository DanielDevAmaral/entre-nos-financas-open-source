"use client";
import { useId, useState } from "react";
import { Button } from "../ds/button.tsx";
import { Select } from "../ds/select";
import { FamilyDialog } from "../dialogs/family-dialog";
import { api } from "../lib/api.ts";
import { formValues } from "../lib/form.ts";
import { today } from "../lib/dates.ts";
import { money } from "../lib/money.ts";
import { plainMoney, brDate } from "../../src/domain/format.ts";
import { inputCents, planPaymentStatus, type PlanPaymentStatus } from "../../src/domain/finance.ts";
import type { Action } from "../hooks/use-action.ts";
import type { MonthItem } from "../hooks/use-month-data.ts";

/** "Atualizar compromisso": marca o item do mês como pago/recebido. */
export function CheckDialog({
  open,
  selected,
  ...form
}: Omit<CheckFormProps, "selected"> & { open: boolean; selected: MonthItem | null }) {
  return (
    <FamilyDialog
      open={open}
      title="Atualizar compromisso"
      busy={form.action.busy}
      error={form.action.error}
      onClose={form.onClose}
    >
      {selected && <CheckForm key={selected.id} selected={selected} {...form} />}
    </FamilyDialog>
  );
}

type CheckFormProps = {
  selected: MonthItem;
  hidden: boolean;
  action: Action;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

function CheckForm({ selected, hidden, action, onClose, onSaved }: CheckFormProps) {
  const { busy } = action;
  const defaultAmount = selected.paid_cents ?? selected.planned_cents;
  const [amount, setAmount] = useState(defaultAmount === null ? "" : plainMoney(defaultAmount));
  const [status, setStatus] = useState<PlanPaymentStatus>(selected.status === "done" ? "open" : "done");
  const balanceId = useId();
  const planned = selected.planned_cents === null ? null : BigInt(selected.planned_cents);
  const hasPlannedAmount = planned !== null && planned > 0n;
  const isIncome = selected.purpose === "income";
  const isSaving = selected.purpose === "saving";
  let balance = "";
  if (hasPlannedAmount && status !== "open" && amount.trim()) {
    try {
      const paid = inputCents(amount);
      if (paid > 0n && planPaymentStatus(status, planned, paid) === "partial") {
        const remaining = money((planned - paid).toString(), selected.currency, hidden);
        balance = isIncome
          ? `Recebimento parcial. Faltam ${remaining} para receber.`
          : isSaving
            ? `Reserva parcial. Faltam ${remaining} para reservar.`
            : `Pagamento parcial. Faltam ${remaining} para pagar.`;
      }
    } catch {
      // O servidor valida o valor ao salvar.
    }
  }
  return (
    <form
      onSubmit={(e) => {
        const v = formValues(e);
        void action.work(async () => {
          const payment = v.amount?.trim() ? inputCents(v.amount) : null;
          await api("routine/check", {
            id: selected.id,
            version: selected.version,
            status: planPaymentStatus(status, planned, payment),
            amount: v.amount || null,
            date: v.date || null,
            event_id: v.event_id || null,
          });
          onClose();
          await onSaved();
        });
      }}
    >
      <p>
        <strong>{selected.label}</strong>
      </p>
      <label>
        Como está?
        <Select value={status} onChange={(e) => setStatus(e.target.value as PlanPaymentStatus)}>
          <option value="done">
            {isIncome ? "Registrar recebimento" : isSaving ? "Registrar reserva" : "Registrar pagamento"}
          </option>
          {!hasPlannedAmount && (
            <option value="partial">
              {isIncome ? "Recebido em parte" : isSaving ? "Reservado em parte" : "Pago parcialmente"}
            </option>
          )}
          <option value="open">Em aberto</option>
        </Select>
      </label>
      <label>
        {isIncome ? "Total recebido até agora" : isSaving ? "Total reservado até agora" : "Total pago até agora"}
        <input
          name="amount"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0,00"
          aria-describedby={balanceId}
        />
      </label>
      <div className="ds-caption" id={balanceId} aria-live="polite">{balance}</div>
      <label>
        Data (opcional)
        <input
          type="date"
          name="date"
          defaultValue={selected.paid_date ?? today()}
        />
      </label>
      {selected.candidates.length > 0 && (
        <>
          <label>
            Vincular a movimento do Extrato
            <Select name="event_id" defaultValue={selected.event_id ?? ""}>
              <option value="">Apenas marcar no plano (sem vincular)</option>
              {selected.candidates.map((e) => (
                <option key={e.id} value={e.id}>
                  {brDate(e.transaction_date)} · {e.name.slice(0, 75)}
                </option>
              ))}
            </Select>
          </label>
          {!selected.event_id && selected.candidates.length === 1 && (
            <p className="ds-caption">
              Encontramos 1 movimento parecido no Extrato — selecione acima para marcar como contabilizado.
            </p>
          )}
          <p className="ds-caption">
            O valor conciliado conta uma vez no Extrato.
          </p>
        </>
      )}
      <Button
        type="submit"
        variant="primary"
        busy={busy}
        busyLabel="Salvando…"
      >
        Atualizar compromisso
      </Button>
    </form>
  );
}
