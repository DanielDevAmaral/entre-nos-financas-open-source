"use client";
import { useRouter } from "next/navigation";
import { Button } from "../button";
import { Callout } from "../ds/callout";
import type { FixedConflict } from "./fixed-form-model.ts";

/** Aviso de possível duplicidade: o que já existe e a escolha de criar mesmo assim. */
export function FixedConflictNotice({
  conflict,
  busy,
  onForce,
  onCancel,
}: {
  conflict: FixedConflict[];
  busy: boolean;
  onForce: () => void;
  onCancel: () => void;
}) {
  const names = conflict.map((c) => c.label).join(", ");
  const router = useRouter();
  return (
    <Callout
      tone="warn"
      icon="!"
      title="Parece que você já tem esta conta fixa"
      details={
        <div className="family-actions">
          <Button onClick={() => router.push("/espaco?painel=fixed")}>
            Ver a existente
          </Button>
          <Button variant="quiet" onClick={onCancel} disabled={busy}>
            Não criar
          </Button>
          <Button variant="primary" onClick={onForce} busy={busy}>
            Criar mesmo assim
          </Button>
        </div>
      }
    >
      Já existe: {names}. Se criar de novo, ela pode aparecer em dobro nos
      Custos fixos.
    </Callout>
  );
}
