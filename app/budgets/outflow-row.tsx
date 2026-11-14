"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../button";
import { Collapse } from "../ds/collapse";
import { StatusChip } from "../ds/status-chip";
import { BudgetReference } from "./budget-reference";
import { BudgetSummary } from "./budget-summary";
import { STATE_VIEW, type Money } from "./budget-view-model.ts";
import type { OutflowRowModel } from "./outflow-model.ts";

type Props = {
  row: OutflowRowModel;
  open: boolean;
  fmt: Money;
  month: string;
  hidden: boolean;
  reader: boolean;
  onToggle: () => void;
  onDetail: (categoryId: string) => void;
  onForm: (categoryId: string, cents?: bigint) => void;
};

/** Uma categoria: linha que nomeia a fatia e, aberta, mostra o teto. */
export function OutflowRow(props: Props) {
  const { row, open, fmt, onToggle } = props;
  const view = row.card ? STATE_VIEW[row.card.state] : null;
  const bodyId = `outflow-${row.key}`;
  // Só monta o conteúdo na primeira abertura (a referência busca no servidor);
  // depois fica montado para o fechar também animar.
  const [seen, setSeen] = useState(open);
  if (open && !seen) setSeen(true);
  return (
    <div className="outflow-item">
      <button
        type="button"
        className="outflow-row"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <span className="outflow-dot" style={{ background: row.color }} aria-hidden="true" />
        <span className="outflow-name">
          <strong>{row.name}</strong>
          {view ? (
            <StatusChip tone={view.tone} label={view.chip} />
          ) : (
            <small>{row.categoryId ? "Sem teto" : "Saídas sem categoria"}</small>
          )}
        </span>
        <span className="outflow-val">
          <b>
            {fmt(row.committed)}
            <span className="ds-collapse-arrow" aria-hidden="true">↓</span>
          </b>
          <small>{row.percent}%</small>
        </span>
      </button>
      <Collapse id={bodyId} open={open}>
        <div className="outflow-body">
          {seen && <OutflowBody {...props} />}
        </div>
      </Collapse>
    </div>
  );
}

function OutflowBody({ row, fmt, month, hidden, reader, onDetail, onForm }: Props) {
  const router = useRouter();
  const id = row.categoryId;
  if (row.card && id)
    return (
      <>
        <BudgetSummary card={row.card} fmt={fmt} />
        <div className="budget-actions">
          <Button onClick={() => onDetail(id)}>Ver o que compõe</Button>
          {!reader && (
            <Button variant="quiet" onClick={() => onForm(id)}>
              Alterar o teto
            </Button>
          )}
        </div>
      </>
    );
  const nums = (
    <div className="budget-nums">
      <span>
        Já gastou<b>{fmt(row.spent)}</b>
      </span>
      <span>
        Ainda vai pagar<b>{fmt(row.open)}</b>
      </span>
    </div>
  );
  if (!id)
    return (
      <>
        {nums}
        <p className="fine">
          Dê uma categoria a essas saídas em Movimentos para elas entrarem na
          conta certa.
        </p>
        <div className="budget-actions">
          <Button onClick={() => router.push("/movimentos")}>
            Ir para Movimentos
          </Button>
        </div>
      </>
    );
  return (
    <>
      {nums}
      <BudgetReference
        categoryId={id}
        month={month}
        fmt={fmt}
        hidden={hidden || reader}
        onUse={(cents) => onForm(id, cents)}
      />
      {!reader && (
        <div className="budget-actions">
          <Button variant="primary" onClick={() => onForm(id)}>
            Definir um teto
          </Button>
        </div>
      )}
    </>
  );
}
