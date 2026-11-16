"use client";
import { useState } from "react";
import type { Movement } from "../../src/domain/movements.ts";
import { FixedRowAction } from "../fixed/fixed-row-action";
import { rowAction } from "../fixed/fixed-row-model.ts";
import { RejectMovementDialog } from "./reject-movement-dialog";
import { RowMenu, type RowMenuItem } from "./row-menu";

type ButtonState = "idle" | "loading" | "success" | "error";

/**
 * Ações secundárias de uma linha de Movimentos: o menu "⋯" no canto e os
 * diálogos que ele abre. Fica FORA do <details> da linha porque um <dialog>
 * dentro de um <details> fechado não aparece.
 */
export function MovementRowActions({
  row,
  categories,
  reader,
  canReject,
  busy,
  error,
  rejectState,
  onReject,
  onGoToReview,
  refresh,
  fixedOpen = false,
  onFixedClose,
}: {
  row: Movement;
  categories: { id: string; name: string; fixed?: boolean }[];
  reader: boolean;
  canReject: boolean;
  busy: boolean;
  error: string;
  rejectState?: ButtonState;
  onReject: (note: string, close: () => void) => void;
  onGoToReview: () => void;
  refresh: () => Promise<void>;
  /** Aberto de fora (atalho no diálogo de categoria). */
  fixedOpen?: boolean;
  onFixedClose?: () => void;
}) {
  const [dialog, setDialog] = useState<"reject" | "fixed" | null>(null);
  const close = () => {
    setDialog(null);
    onFixedClose?.();
  };
  const items: RowMenuItem[] = [];
  if (!reader && rowAction(row))
    items.push({
      label: "Tornar conta fixa",
      icon: "↻",
      onSelect: () => setDialog("fixed"),
    });
  if (!reader && canReject)
    items.push({
      label: "Rejeitar",
      icon: "✕",
      tone: "danger",
      onSelect: () => setDialog("reject"),
    });
  return (
    <>
      <RowMenu label={`Mais ações: ${row.description}`} items={items} />
      <FixedRowAction
        row={row}
        categories={categories}
        open={dialog === "fixed" || fixedOpen}
        onClose={close}
        onGoToReview={onGoToReview}
        refresh={refresh}
      />
      {canReject && (
        <RejectMovementDialog
          open={dialog === "reject"}
          busy={busy}
          error={error}
          state={rejectState}
          onClose={close}
          onConfirm={onReject}
        />
      )}
    </>
  );
}
