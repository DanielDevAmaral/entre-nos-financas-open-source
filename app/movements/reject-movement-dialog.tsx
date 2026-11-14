"use client";
import { Button } from "../button";
import { FamilyDialog } from "../dialogs/family-dialog";

type ButtonState = "idle" | "loading" | "success" | "error";

/**
 * Diálogo de "Rejeitar" um movimento do banco: pede o motivo antes de deixar o
 * movimento fora dos totais. Quem abre é o menu "⋯" da linha. Quem chama faz a
 * gravação e fecha o diálogo pelo `close` recebido em onConfirm, só quando der
 * certo.
 */
export function RejectMovementDialog({
  open,
  busy,
  error,
  state,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  error: string;
  state?: ButtonState;
  onClose: () => void;
  onConfirm: (note: string, close: () => void) => void;
}) {
  return (
    <FamilyDialog
      open={open}
      title="Deixar fora dos totais?"
      busy={busy}
      error={open ? error : ""}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const note = String(new FormData(e.currentTarget).get("note") ?? "");
          onConfirm(note, onClose);
        }}
      >
        <p className="fine">
          O movimento continua guardado, mas para de contar nos gastos e
          entradas do mês.
        </p>
        <label>
          Por que deixar fora dos totais?
          <input
            name="note"
            required
            minLength={8}
            maxLength={1000}
            placeholder="Ex.: não é um gasto da família"
          />
        </label>
        <div className="fixed-choices">
          <Button
            type="submit"
            variant="primary"
            state={state}
            busyLabel="Rejeitando…"
          >
            Confirmar rejeição
          </Button>
          <Button
            type="button"
            variant="quiet"
            disabled={busy}
            onClick={onClose}
          >
            Voltar
          </Button>
        </div>
      </form>
    </FamilyDialog>
  );
}
