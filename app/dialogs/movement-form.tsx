"use client";
import { useState } from "react";
import { CategoryPicker } from "../family-categories";
import { formValues } from "../lib/form.ts";
import { today } from "../lib/dates.ts";
import { isPairedKind, movementBody } from "./movement-payload.ts";
import type { Data } from "../hooks/use-month-data.ts";
import type { Currency } from "../../src/domain/finance.ts";

export function MovementForm({
  initialKind = "expense",
  accounts,
  categories,
  currency,
  busy,
  canMarkFixed,
  onFixedChanged,
  submit,
}: {
  initialKind?: string;
  accounts: Data["state"]["accounts"];
  categories: Data["state"]["categories"];
  currency: Currency;
  busy: boolean;
  canMarkFixed: boolean;
  onFixedChanged: () => void;
  submit: (body: Record<string, unknown>) => Promise<void>;
}) {
  const [kind, setKind] = useState(initialKind),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const account = accounts.find((a) => a.id === from),
    counter = accounts.find((a) => a.id === to),
    paired = isPairedKind(kind);
  return (
    <form
      onSubmit={(e) => {
        const v = formValues(e);
        // Valor inválido segue indo como {} para a API responder o erro (igual a antes).
        void submit(movementBody(v, kind, to, counter?.currency) ?? {});
      }}
    >
      <label>
        O que aconteceu?
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="expense">Gasto fora do plano</option>
          <option value="income">Entrada extra</option>
          <option value="transfer">Transferência entre nossas contas</option>
          <option value="card_payment">Pagamento de fatura</option>
          <option value="fx">Conversão de moeda</option>
          <option value="investment_buy">Aporte em investimento</option>
          <option value="investment_sell">Resgate de investimento</option>
          <option value="yield">Rendimento</option>
        </select>
      </label>
      <label>
        Descrição
        <input
          name="description"
          required
          maxLength={180}
          placeholder="Ex.: passeio em família…"
        />
      </label>
      <label>
        {kind === "investment_sell"
          ? "Conta que recebeu o resgate"
          : paired
            ? "Saiu de"
            : "Conta"}
        <select
          name="account_id"
          required
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setTo("");
          }}
        >
          <option value="">Escolher conta</option>
          {accounts
            .filter(
              (a) =>
                a.currency === currency &&
                (kind !== "card_payment" || a.kind !== "card"),
            )
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
        </select>
      </label>
      {paired && (
        <label>
          {kind === "investment_sell" ? "Investimento resgatado" : "Foi para"}
          <select
            name="counter_account_id"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          >
            <option value="">Escolher destino</option>
            {accounts
              .filter(
                (a) =>
                  a.id !== from &&
                  (kind === "fx"
                    ? a.currency !== account?.currency
                    : a.currency === account?.currency) &&
                  (kind !== "card_payment" || a.kind === "card") &&
                  (!["investment_buy", "investment_sell"].includes(kind) ||
                    a.kind === "investment"),
              )
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
          </select>
        </label>
      )}
      <label>
        Valor {account?.currency ?? currency}
        <input
          name="amount"
          inputMode="decimal"
          pattern="[0-9.]+,[0-9]{2}"
          placeholder="0,00"
          required
        />
      </label>
      {kind === "fx" && (
        <label>
          Valor recebido em {counter?.currency ?? "outra moeda"}
          <input
            name="counter_amount"
            inputMode="decimal"
            pattern="[0-9.]+,[0-9]{2}"
            placeholder="0,00"
            required
          />
        </label>
      )}
      <label>
        Data
        <input name="date" type="date" required defaultValue={today()} />
      </label>
      {!paired && (
        <CategoryPicker
          categories={categories}
          required
          canMarkFixed={canMarkFixed}
          onFixedChanged={onFixedChanged}
        />
      )}
      {paired && (
        <p className="fine">
          Registra os dois lados uma única vez. Transferir ou converter seu
          dinheiro não cria renda nem consumo.
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Salvando…" : "Registrar para nós dois"}
      </button>
    </form>
  );
}
