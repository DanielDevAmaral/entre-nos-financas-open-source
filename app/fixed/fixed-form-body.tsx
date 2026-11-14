"use client";
import { useState, type FormEvent } from "react";
import { Button } from "../button";
import { Callout } from "../ds/callout";
import { Row } from "../ds/row";
import { StatusChip } from "../ds/status-chip";
import { api } from "../lib/api.ts";
import { brDate } from "../../src/domain/format.ts";
import type { Action } from "../hooks/use-action.ts";
import { FixedConflictNotice } from "./fixed-conflict-notice";
import { FixedFormFields } from "./fixed-form-fields";
import {
  fixedPayload,
  nextText,
  validateFixed,
  type CreateFixedResult,
  type FixedConflict,
  type FixedOrigin,
} from "./fixed-form-model.ts";
import {
  createdNotice,
  isAlreadyInSeries,
  valuesFromForm,
  type FixedNotice,
} from "./fixed-row-model.ts";

type BodyProps = {
  origin: FixedOrigin;
  categories: { id: string; name: string; fixed?: boolean }[];
  action: Action;
  onCreated: (notice: FixedNotice) => void;
  onClose: () => void;
  refresh: () => Promise<void>;
};

/** Formulário, aviso de duplicidade e "já é conta fixa" do diálogo. */
export function FixedFormBody({
  origin,
  categories,
  action,
  onCreated,
  onClose,
  refresh,
}: BodyProps) {
  const [values, setValues] = useState(origin.values);
  const [submitted, setSubmitted] = useState(false);
  const [conflict, setConflict] = useState<FixedConflict[] | null>(null);
  const [already, setAlready] = useState(false);
  const errors = submitted ? validateFixed(values, origin) : {};

  const readForm = (form: HTMLFormElement) =>
    valuesFromForm(Object.fromEntries(new FormData(form)));

  const send = (confirm: boolean, current = values) => {
    setSubmitted(true);
    const payload = fixedPayload(current, origin, confirm);
    if (!payload) return;
    void action.work(async () => {
      try {
        const result = await api<CreateFixedResult>(
          "recurrences/from-event",
          payload,
        );
        if ("conflict" in result) return setConflict(result.conflict);
        onCreated(createdNotice(result, nextText(current, origin)));
        onClose();
        await refresh();
      } catch (e) {
        if (!isAlreadyInSeries(e)) throw e;
        setAlready(true);
      }
    }, "");
  };

  if (already)
    return (
      <>
        <Callout
          tone="accent"
          icon="↻"
          title="Esta já é uma conta fixa"
        >
          Este movimento já está ligado a uma conta fixa, então não precisa
          criar outra.
        </Callout>
        <div className="family-actions">
          <Button variant="primary" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </>
    );

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    send(false, readForm(e.currentTarget));
  };

  return (
    <form
      onSubmit={onSubmit}
      onChange={(e) => {
        setValues(readForm(e.currentTarget));
        setConflict(null);
      }}
      noValidate
    >
      <Row
        title={origin.description}
        sub={`${origin.account} · ${brDate(origin.date)}`}
        trail={<StatusChip tone="ok" label="Aprovada" />}
      />
      {conflict && (
        <FixedConflictNotice
          conflict={conflict}
          busy={action.busy}
          onForce={() => send(true)}
          onCancel={onClose}
        />
      )}
      <FixedFormFields
        initial={origin.values}
        current={values}
        errors={errors}
        categories={categories}
        account={origin.account}
        next={nextText(values, origin)}
        startsAtOrigin={values.startDate === origin.date}
        originDate={origin.date}
      />
      <div className="family-actions">
        <Button variant="quiet" onClick={onClose} disabled={action.busy}>
          Cancelar
        </Button>
        <Button type="submit" variant="primary" busy={action.busy}>
          Criar conta fixa
        </Button>
      </div>
    </form>
  );
}
