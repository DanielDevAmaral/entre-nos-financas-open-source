"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * Janela de diálogo do app (<dialog> nativo): título, botão fechar, bloqueio
 * de fechamento enquanto grava e erro da ação dentro da janela. Cada formulário
 * (item, conferência, mês, entrada, movimento) usa esta mesma janela.
 */
export function FamilyDialog({
  open,
  title,
  busy,
  error,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  busy: boolean;
  error: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open) {
      if (!el.open) el.showModal();
    } else if (el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="family-dialog"
      onCancel={(event) => {
        if (busy) event.preventDefault();
        else onClose();
      }}
      onClose={onClose}
      aria-labelledby={titleId}
    >
      {open && (
        <>
          <div className="family-section">
            <h2 id={titleId}>{title}</h2>
            <button aria-label="Fechar" disabled={busy} onClick={onClose}>
              ✕
            </button>
          </div>
          {children}
          {error && (
            <p className="family-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </dialog>
  );
}
