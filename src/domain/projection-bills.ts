import { diffDays } from "./day.ts";
import { dateOnly, normalize } from "./finance.ts";
import type { Day } from "./projection.ts";
import {
  max,
  outFlow,
  type Quality,
  type ReconciledFlow,
} from "./projection-reconcile-shared.ts";

export type BillPayment = {
  id: string;
  cents: bigint;
  date: Day;
  covered: boolean;
};

export type BillInput = {
  card: string;
  dueMonth: string;
  due: Day;
  bankTotal: bigint | null;
  bankClosed: boolean;
  needsReview: boolean;
  manual: { amount: bigint; paid: boolean } | null;
  estimate: bigint;
  payments: BillPayment[];
};

// Regra 3: fatura de cartão. Deriva (nom, cons) antes dos pagamentos, depois
// abate pagamentos covered e agenda os não-covered futuros.
export function reconcileBill(bill: BillInput, today: Day): ReconciledFlow[] {
  const due = dateOnly(bill.due);
  const key = `bill:${bill.card}:${bill.dueMonth}`;
  const source = key;
  const manualAmount = bill.manual?.amount ?? 0n;

  // manual.paid => obrigação quitada manualmente, sem fluxo.
  if (bill.manual?.paid) return [];

  // Valor da fatura ANTES dos pagamentos.
  let nomBase: bigint;
  let consBase: bigint;
  let quality: Quality;
  if (bill.needsReview && bill.bankTotal === null) {
    nomBase = bill.estimate;
    consBase = max(bill.estimate, manualAmount);
    quality = "inconsistent";
  } else if (bill.bankClosed && bill.bankTotal !== null && !bill.needsReview) {
    nomBase = bill.bankTotal;
    consBase = bill.bankTotal;
    quality = "confirmed";
  } else if (bill.bankTotal !== null) {
    // Aberta com banco.
    nomBase = max(bill.bankTotal, bill.estimate);
    consBase = max(nomBase, manualAmount);
    quality = "estimated";
  } else if (bill.manual !== null) {
    // Só manual.
    nomBase = manualAmount;
    consBase = max(manualAmount, bill.estimate);
    quality = "planned";
  } else {
    // Nenhum.
    nomBase = bill.estimate;
    consBase = bill.estimate;
    quality = "estimated";
  }

  // Pagamentos covered abatem o restante (nom e cons separados, nunca abaixo de 0).
  let coveredSum = 0n;
  const scheduledPayments: BillPayment[] = [];
  for (const payment of bill.payments) {
    if (payment.covered) {
      coveredSum += payment.cents;
    } else if (dateOnly(payment.date) >= today) {
      // Pagamento não refletido ainda, com data futura: AGENDADO.
      scheduledPayments.push(payment);
    }
    // Não covered e vencido: sem evento e sem agendamento conhecido; o valor
    // continua no restante da fatura (cai no fluxo do vencimento).
  }

  let nomRemaining = max(nomBase - coveredSum, 0n);
  let consRemaining = max(consBase - coveredSum, 0n);

  const flows: ReconciledFlow[] = [];

  // Agendados: cada um sai na sua data por min(cents, restante), sem somar acima
  // do restante. Ordenados por data e id para determinismo.
  const ordered = [...scheduledPayments].sort((a, b) =>
    a.date === b.date
      ? a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0
      : a.date < b.date
        ? -1
        : 1,
  );
  for (const payment of ordered) {
    const nomTake = payment.cents < nomRemaining ? payment.cents : nomRemaining;
    const consTake =
      payment.cents < consRemaining ? payment.cents : consRemaining;
    if (nomTake <= 0n && consTake <= 0n) continue;
    flows.push(
      outFlow(
        `${key}:sched:${payment.id}`,
        dateOnly(payment.date),
        nomTake,
        dateOnly(payment.date),
        consTake,
        quality,
        [source],
        "Pagamento de fatura agendado.",
        true,
      ),
    );
    nomRemaining -= nomTake;
    consRemaining -= consTake;
  }

  // Restante da fatura no vencimento.
  if (nomRemaining > 0n || consRemaining > 0n) {
    flows.push(
      outFlow(
        key,
        due,
        nomRemaining,
        due,
        consRemaining,
        quality,
        [source],
        "Fatura de cartão a pagar no vencimento.",
      ),
    );
  }
  return flows;
}

export type SettledBillPayment = {
  id: string;
  date: Day;
  cents: bigint;
  description: string;
  counterAccountId: string | null;
};

const BILL_STOPWORDS = new Set([
  "fatura",
  "cartao",
  "credito",
  "debito",
  "automatico",
  "pagamento",
  "banco",
  "conta",
  "visa",
  "mastercard",
  "elo",
  "amex",
  "itau",
]);

function significantTokens(text: string): string[] {
  return normalize(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4 && !BILL_STOPWORDS.has(t));
}

function absBig(v: bigint): bigint {
  return v < 0n ? -v : v;
}

// Casa pagamentos de fatura já liquidados na conta corrente com as faturas
// conhecidas, evitando cobrar em dobro quando bank_card_bills.payments vem vazio.
export function attachSettledBillPayments(input: {
  bills: readonly BillInput[];
  cardNames: ReadonlyMap<string, string>;
  payments: readonly SettledBillPayment[];
  today: Day;
}): BillInput[] {
  const today = dateOnly(input.today);
  const out = input.bills.map((b) => ({ ...b, payments: [...b.payments] }));
  const order = out
    .map((bill, index) => ({ bill, index }))
    .sort((a, b) =>
      a.bill.due === b.bill.due
        ? a.bill.card < b.bill.card
          ? -1
          : a.bill.card > b.bill.card
            ? 1
            : a.index - b.index
        : a.bill.due < b.bill.due
          ? -1
          : 1,
    );

  const used = new Set<string>();
  const descTokensById = new Map(
    input.payments.map((p) => [p.id, new Set(significantTokens(p.description))]),
  );

  for (const { bill } of order) {
    const base = bill.bankTotal ?? bill.manual?.amount ?? bill.estimate;
    const alreadyCovered = bill.payments
      .filter((p) => p.covered)
      .reduce((sum, p) => sum + p.cents, 0n);
    if (base <= 0n || bill.manual?.paid || alreadyCovered >= base) continue;

    const due = dateOnly(bill.due);
    const cardTokens = significantTokens(input.cardNames.get(bill.card) ?? "");

    let best: {
      payment: SettledBillPayment;
      tier: number;
      dayDist: number;
      centsDiff: bigint;
    } | null = null;

    for (const p of input.payments) {
      if (used.has(p.id) || p.cents <= 0n) continue;
      const pDate = dateOnly(p.date);
      const delta = diffDays(due, pDate);
      if (delta < -15 || delta > 10) continue;

      const pTokens = descTokensById.get(p.id)!;
      const tier =
        p.counterAccountId === bill.card
          ? 1
          : cardTokens.some((t) => pTokens.has(t))
            ? 2
            : p.cents === base
              ? 3
              : 0;
      if (tier === 0) continue;

      const dayDist = Math.abs(delta);
      const centsDiff = absBig(p.cents - base);
      if (
        !best ||
        tier < best.tier ||
        (tier === best.tier &&
          (dayDist < best.dayDist ||
            (dayDist === best.dayDist &&
              (centsDiff < best.centsDiff ||
                (centsDiff === best.centsDiff && p.id < best.payment.id)))))
      ) {
        best = { payment: p, tier, dayDist, centsDiff };
      }
    }

    if (!best) continue;
    const p = best.payment;
    used.add(p.id);
    const pDate = dateOnly(p.date);
    if (
      bill.payments.some(
        (existing) =>
          existing.covered &&
          dateOnly(existing.date) === pDate &&
          existing.cents === p.cents,
      )
    ) {
      continue;
    }

    const effectiveCents =
      bill.bankClosed &&
      bill.bankTotal !== null &&
      due <= today &&
      p.cents * 100n >= bill.bankTotal * 98n &&
      p.cents * 100n <= bill.bankTotal * 102n
        ? bill.bankTotal
        : p.cents;

    bill.payments.push({
      id: p.id,
      cents: effectiveCents,
      date: pDate,
      covered: true,
    });
  }

  return out;
}
