"use client";
import type { CSSProperties } from "react";
import { brDate } from "../../src/domain/format.ts";
import { categoryColor } from "../../src/domain/category-color.ts";
import type { AdjustDraft } from "../../src/domain/movement-kind.ts";
import {
  movementGroup,
  movementTitle,
  type Movement,
} from "../../src/domain/movements.ts";
import { Collapsible } from "../collapsible";
import type { ButtonState } from "../ds/button";
import { IconBadge } from "../ds/icon-badge";
import { cx } from "../ds/shared";
import { StatusChip } from "../ds/status-chip";
import { CategoryIcon } from "../family-categories";
import { FamilyIcon } from "../family-extras";
import type { KindChoices } from "./change-kind-dialog";
import { hasRowMenuItems, MovementRowActions } from "./row-actions";

const KIND_LABELS: Record<string, string> = {
  income: "Entrada",
  expense: "Gasto",
  transfer: "Entre nossas contas",
  fx: "Câmbio",
  card_purchase: "Compra no crédito",
  card_payment: "Pagamento de fatura",
  fee: "Tarifa",
  investment_buy: "Investimento",
  investment_sell: "Resgate",
  yield: "Rendimento",
  refund: "Reembolso",
};

const NEUTRAL_KINDS = new Set([
  "transfer",
  "fx",
  "card_payment",
  "investment_buy",
  "investment_sell",
]);

/**
 * Uma linha da lista de Movimentos: ícone de categoria, título, metadados
 * com chip clicável de categoria, detalhes expansíveis e menu de ações.
 */
export function MovementRow({
  row,
  future = false,
  categoryColorValue,
  categories,
  reader,
  busy,
  error,
  hasBankMeta,
  fixingOpen,
  onFixingClose,
  money,
  kindChoices,
  actionState,
  onOpenCategorize,
  onReject,
  onChangeKind,
  onRestore,
  onRename,
  onGoToReview,
  refresh,
}: {
  row: Movement;
  future?: boolean;
  categoryColorValue?: string;
  categories: { id: string; name: string; fixed?: boolean }[];
  reader: boolean;
  busy: boolean;
  error: string;
  hasBankMeta: boolean;
  fixingOpen: boolean;
  onFixingClose: () => void;
  money: (amount: string) => string;
  kindChoices: KindChoices;
  actionState: Record<string, ButtonState>;
  onOpenCategorize: () => void;
  onReject: (note: string, close: () => void) => void;
  onChangeKind: (draft: AdjustDraft, close: () => void) => void;
  onRestore: () => void;
  onRename: (name: string | null, close: () => void) => void;
  onGoToReview: () => void;
  refresh: () => Promise<void>;
}) {
  const type = movementGroup(row);
  const neutral = NEUTRAL_KINDS.has(row.kind ?? "");
  const amount = BigInt(row.amount);
  const isEvent = row.id.startsWith("event:");
  const isConfirmedEvent = isEvent && type !== "transfer";
  const canReopenCategory =
    !reader && !row.removed && ((hasBankMeta && !neutral) || isConfirmedEvent);
  const canReject = hasBankMeta || isEvent;
  const hasMenu = hasRowMenuItems(row, reader, canReject, canReopenCategory);
  const hasCategory = type !== "transfer" && !row.review && !!row.category;
  const catColor =
    categoryColorValue ??
    (row.category ? categoryColor(row.category) : undefined);
  const showBankDescription =
    movementTitle(row).trim() !== row.description.trim();

  const symbolTone = row.review
    ? "warn"
    : neutral
      ? "neutral"
      : amount > 0n
        ? "ok"
        : "danger";

  const savedLabel =
    actionState["kind:" + row.id] === "success"
      ? "Tipo corrigido"
      : actionState["restore:" + row.id] === "success"
        ? "Voltou a contar"
        : actionState["reject:" + row.id] === "success" && row.removed
          ? "Removido"
          : null;

  return (
    <div className="relative">
      <Collapsible
        className={cx(
          "rounded-none border-0 bg-transparent [&_summary]:px-0 [&_summary]:py-3 [&>div]:px-0 [&>div]:pb-3 [&>div]:pt-0",
          hasMenu ? "[&_summary]:pr-11" : "[&_summary]:pr-1",
          row.removed && "opacity-60",
        )}
        arrow={false}
        summary={
          <>
            <IconBadge
              tone={hasCategory ? undefined : symbolTone}
              {...(hasCategory && catColor
                ? {
                    "data-cat": "",
                    style: {
                      "--tone": catColor,
                      "--badge-color": catColor,
                    } as CSSProperties,
                  }
                : {})}
              className={
                canReopenCategory
                  ? "cursor-pointer transition-all hover:scale-105 hover:ring-2 hover:ring-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  : undefined
              }
              icon={
                type === "transfer" ? (
                  <FamilyIcon name="movements" />
                ) : row.review ? (
                  <span aria-hidden="true">?</span>
                ) : row.category ? (
                  <CategoryIcon name={row.category} />
                ) : (
                  <span aria-hidden="true">
                    {neutral ? "↔" : amount > 0n ? "↙" : "↗"}
                  </span>
                )
              }
              role={canReopenCategory ? "button" : undefined}
              tabIndex={canReopenCategory ? 0 : undefined}
              title={canReopenCategory ? "Alterar categoria" : undefined}
              data-editable={canReopenCategory || undefined}
              onClick={
                canReopenCategory
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onOpenCategorize();
                    }
                  : undefined
              }
              onKeyDown={
                canReopenCategory
                  ? (e) => {
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      onOpenCategorize();
                    }
                  : undefined
              }
            />
            <span className="min-w-0 flex-1">
              <strong
                className={cx(
                  "line-clamp-2 text-sm font-medium text-ink",
                  row.removed && "line-through",
                )}
              >
                {movementTitle(row)}
              </strong>
              {row.name && row.name !== row.description && (
                <small className="block pt-0.5 text-xs text-muted">
                  {row.description}
                </small>
              )}
              <small className="flex flex-wrap items-center gap-1.5 pt-1.5 text-xs text-muted">
                {row.cardLabel ? (
                  <StatusChip icon="" label={row.cardLabel} />
                ) : (
                  <span>{row.account}</span>
                )}
                {future && (
                  <StatusChip
                    tone="warn"
                    label={row.scheduled ? "Agendado" : "Previsto"}
                  />
                )}
                {hasCategory &&
                  (canReopenCategory ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/70 px-2 py-0.5 text-[0.75rem] font-medium text-ink transition-colors hover:border-accent/40 hover:bg-accent-soft/70 hover:text-accent-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onOpenCategorize();
                      }}
                    >
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={catColor ? { backgroundColor: catColor } : undefined}
                        aria-hidden="true"
                      />
                      <span>{row.category}</span>
                      <span
                        className="text-[0.65rem] opacity-60"
                        aria-hidden="true"
                      >
                        ▾
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/60 px-2 py-0.5 text-[0.75rem] font-medium text-muted">
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={catColor ? { backgroundColor: catColor } : undefined}
                        aria-hidden="true"
                      />
                      <span>{row.category}</span>
                    </span>
                  ))}
                {row.fixed && (
                  <StatusChip
                    ghost
                    tone="accent"
                    icon="↻"
                    label="Conta fixa"
                  />
                )}
                {row.tag && <StatusChip ghost icon="" label={row.tag} />}
                {row.removed && (
                  <StatusChip
                    ghost
                    tone="warn"
                    icon=""
                    label="Fora dos totais"
                  />
                )}
                {savedLabel && (
                  <StatusChip tone="ok" icon="✓" label={savedLabel} />
                )}
              </small>
              {row.review && (
                <em className="mt-1 block text-xs font-medium text-warn not-italic">
                  {row.duplicate
                    ? "Possível repetição · a conferir"
                    : "A conferir"}
                </em>
              )}
            </span>
            <strong
              className={cx(
                "font-numeric text-sm font-semibold whitespace-nowrap tabular-nums",
                row.review || neutral || row.removed
                  ? "text-muted"
                  : future
                    ? amount > 0n
                      ? "text-ok/75"
                      : "text-muted"
                    : amount > 0n
                      ? "text-ok"
                      : "text-ink",
              )}
            >
              {money(row.amount)}
            </strong>
          </>
        }
      >
        <div className="pl-[42px] pr-2">
          <dl className="m-0 grid grid-cols-2 gap-x-5 gap-y-2.5 border-t border-border/70 pt-2.5 text-xs sm:grid-cols-3">
            {showBankDescription && (
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-[0.6875rem] font-medium text-muted">
                  Descrição no banco
                </dt>
                <dd className="m-0 mt-0.5 font-mono text-xs font-normal text-ink break-words">
                  {row.description}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-[0.6875rem] font-medium text-muted">Tipo</dt>
              <dd className="m-0 mt-0.5 font-medium text-ink">
                {row.review
                  ? "Finalidade a confirmar"
                  : (KIND_LABELS[row.kind ?? ""] ?? "Movimento")}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] font-medium text-muted">Data</dt>
              <dd className="m-0 mt-0.5 font-medium text-ink">
                {brDate(row.date)}
              </dd>
            </div>
            <div>
              <dt className="text-[0.6875rem] font-medium text-muted">
                Situação
              </dt>
              <dd className="m-0 mt-0.5 font-medium text-ink">
                {row.removed === "bank"
                  ? "O banco não traz mais · fora dos totais"
                  : row.removed
                    ? "Removido · fora dos totais"
                    : row.scheduled
                      ? "Agendado · já conta como gasto do mês"
                      : future
                        ? "Data futura · previsto neste mês"
                        : row.cardLabel
                          ? "Compra no cartão · entra na fatura"
                          : row.review
                            ? "Em revisão · fora dos totais"
                            : neutral
                              ? "Entre contas · não conta nos totais"
                              : "Confirmado"}
              </dd>
            </div>
          </dl>
          {row.removed === "bank" && (
            <p className="ds-caption mt-2">
              O banco não traz mais este movimento. Ele volta sozinho se
              reaparecer.
            </p>
          )}
        </div>
      </Collapsible>

      <MovementRowActions
        fixedOpen={fixingOpen}
        onFixedClose={onFixingClose}
        row={row}
        categories={categories}
        reader={reader}
        canReject={canReject}
        busy={busy}
        error={error}
        rejectState={actionState["reject:" + row.id]}
        onReject={onReject}
        kindChoices={kindChoices}
        kindState={actionState["kind:" + row.id]}
        onChangeKind={onChangeKind}
        onRestore={onRestore}
        onCategorize={canReopenCategory ? onOpenCategorize : undefined}
        renameState={actionState["rename:" + row.id]}
        onRename={onRename}
        onGoToReview={onGoToReview}
        refresh={refresh}
      />
    </div>
  );
}
