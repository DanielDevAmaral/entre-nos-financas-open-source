"use client";
import { FamilyDialog } from "./family-dialog";
import { currentMonth, moveMonth, monthTitle } from "../lib/dates.ts";

/** Botão com o mês atual que abre o seletor de mês. */
export function PeriodChip({
  month,
  onClick,
}: {
  month: string;
  onClick: () => void;
}) {
  const title = monthTitle(month);
  return (
    <button
      className="family-period-chip btn btn-sm btn-soft rounded-full"
      aria-label={`Escolher mês: ${title}`}
      onClick={onClick}
    >
      <span>{title}</span>
      <span aria-hidden="true">⌄</span>
    </button>
  );
}

/** "Escolher mês": passos, seletor de mês e volta ao mês atual. */
export function PeriodDialog({
  open,
  month,
  setMonth,
  onClose,
}: {
  open: boolean;
  month: string;
  setMonth: (month: string) => void;
  onClose: () => void;
}) {
  return (
    <FamilyDialog
      open={open}
      title="Escolher mês"
      busy={false}
      error=""
      onClose={onClose}
    >
      <div className="family-period-options">
        <div className="family-period-step">
          <button
            className="btn btn-ghost btn-sm btn-circle"
            aria-label="Mês anterior"
            onClick={() => setMonth(moveMonth(month, -1))}
          >
            ‹
          </button>
          <strong>{monthTitle(month)}</strong>
          <button
            className="btn btn-ghost btn-sm btn-circle"
            aria-label="Próximo mês"
            onClick={() => setMonth(moveMonth(month, 1))}
          >
            ›
          </button>
        </div>
        <label>
          Ir para outro mês
          <input
            aria-label="Ir para outro mês"
            type="month"
            value={month}
            onInput={(e) => {
              if (e.currentTarget.value) setMonth(e.currentTarget.value);
            }}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
          />
        </label>
        <button className="primary btn btn-primary" onClick={onClose}>
          Ver este mês
        </button>
        <button
          className="btn btn-soft"
          onClick={() => {
            setMonth(currentMonth());
            onClose();
          }}
        >
          Voltar ao mês atual
        </button>
      </div>
    </FamilyDialog>
  );
}
