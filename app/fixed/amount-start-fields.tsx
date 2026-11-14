"use client";
import { CategoryPicker } from "../family-categories";
import { FieldError } from "./field-error";
import type { FixedFormErrors, FixedFormValues } from "./fixed-form-model.ts";

/** Valor, início e categoria; valor e categoria podem ficar de fora (conversão de item). */
export function AmountStartFields({
  initial,
  errors,
  idPrefix,
  minDate,
  categories,
  withAmount = true,
  withCategory = true,
}: {
  initial: FixedFormValues;
  errors: FixedFormErrors;
  idPrefix: string;
  minDate: string;
  categories: { id: string; name: string; fixed?: boolean }[];
  withAmount?: boolean;
  withCategory?: boolean;
}) {
  return (
    <>
      {withAmount && (
        <>
          <label>
            Valor esperado
            <input
              name="amount"
              inputMode="decimal"
              defaultValue={initial.amount}
              aria-describedby={`${idPrefix}-error-amount`}
            />
          </label>
          <FieldError id={`${idPrefix}-error-amount`} text={errors.amount} />
        </>
      )}
      <label>
        Começa em
        <input
          name="start_date"
          type="date"
          min={minDate}
          defaultValue={initial.startDate}
          aria-describedby={`${idPrefix}-error-start`}
        />
      </label>
      <FieldError id={`${idPrefix}-error-start`} text={errors.startDate} />
      {withCategory && (
        <CategoryPicker categories={categories} value={initial.categoryId} />
      )}
    </>
  );
}
