"use client";
import { Button } from "../button";
import { FamilyDialog } from "../dialogs/family-dialog";
import { FieldError } from "../fixed/field-error";
import { monthTitle } from "../lib/dates.ts";
import {
  CEILING_ERROR,
  ceilingInput,
  fromOptions,
  removeLabel,
  validFromText,
  type BudgetDraft,
} from "./budget-form-model.ts";
import { BudgetReference } from "./budget-reference";
import type { BudgetCardModel, Money } from "./budget-view-model.ts";

/** Definir ou alterar o teto, com "Vale a partir de" e erro no próprio campo. */
export function BudgetFormDialog({
  draft,
  card,
  name,
  free,
  month,
  currency,
  hidden,
  fmt,
  showError,
  busy,
  error,
  onEdit,
  onSave,
  onRemove,
  onClose,
}: {
  draft: BudgetDraft;
  card: BudgetCardModel | null;
  name: string;
  free: { id: string; name: string }[];
  month: string;
  currency: string;
  hidden: boolean;
  fmt: Money;
  showError: boolean;
  busy: boolean;
  error: string;
  onEdit: (patch: Partial<BudgetDraft>) => void;
  onSave: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  return (
    <FamilyDialog
      open
      title={card ? `Teto de ${name}` : "Definir um teto"}
      busy={busy}
      error={error}
      onClose={onClose}
    >
      <form
        className="budget-stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        {card ? (
          <div>
            <p className="fine">Categoria</p>
            <div className="budget-readonly">{name}</div>
            <p className="fine">
              Hoje o teto é {fmt(card.ceiling)} e vale desde{" "}
              {monthTitle(card.from.slice(0, 7))}.
            </p>
          </div>
        ) : (
          <label>
            Categoria
            <select
              name="category"
              value={draft.categoryId}
              onChange={(e) => onEdit({ categoryId: e.target.value })}
            >
              {free.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {currency === "BRL" && draft.categoryId && (
          <BudgetReference
            categoryId={draft.categoryId}
            month={month}
            fmt={fmt}
            hidden={hidden}
            onUse={(cents) => onEdit({ value: ceilingInput(cents) })}
          />
        )}
        <label>
          Quanto pode gastar por mês
          <input
            name="value"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Ex.: 1.800,00"
            value={draft.value}
            aria-invalid={showError || undefined}
            aria-describedby="budget-value-error"
            onChange={(e) => onEdit({ value: e.target.value })}
          />
        </label>
        <FieldError
          id="budget-value-error"
          text={showError ? CEILING_ERROR : undefined}
        />
        <label>
          Vale a partir de
          <select
            name="from"
            value={draft.from}
            onChange={(e) => onEdit({ from: e.target.value })}
          >
            {fromOptions(month).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <p className="budget-valid text-success" role="status">
          {validFromText(draft.from, month, card ? fmt(card.ceiling) : null)}
        </p>
        <p className="fine">
          Criar ou mudar uma conta fixa nunca muda o teto. Ele só muda aqui.
        </p>
        <div className="budget-actions">
          <Button variant="primary" type="submit" disabled={busy}>
            Salvar teto
          </Button>
          <Button variant="quiet" disabled={busy} onClick={onClose}>
            Cancelar
          </Button>
        </div>
        {card && (
          <div>
            <Button variant="text" disabled={busy} onClick={onRemove}>
              {removeLabel(draft.from, month)}
            </Button>
          </div>
        )}
      </form>
    </FamilyDialog>
  );
}
