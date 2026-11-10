"use client";
import type { ReactNode } from "react";

type StepperProps = {
  /** Texto central em destaque (ex: mês). */
  label: ReactNode;
  /** Legenda secundária abaixo do label. */
  caption?: ReactNode;
  canPrev?: boolean;
  canNext?: boolean;
  /** aria-label dos botões (acessibilidade). */
  prevLabel?: string;
  nextLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
};

/**
 * Navegador ‹ label › genérico (sem domínio). Os botões desabilitam via
 * canPrev/canNext e disparam onPrev/onNext. Estilo todo em family.css.
 */
export function Stepper({
  label,
  caption,
  canPrev = true,
  canNext = true,
  prevLabel = "Anterior",
  nextLabel = "Próximo",
  onPrev,
  onNext,
}: StepperProps) {
  return (
    <div className="ds-stepper">
      <button
        type="button"
        disabled={!canPrev}
        aria-label={prevLabel}
        onClick={onPrev}
      >
        ‹
      </button>
      <span className="ds-stepper-label">
        <b>{label}</b>
        {caption != null ? <small>{caption}</small> : null}
      </span>
      <button
        type="button"
        disabled={!canNext}
        aria-label={nextLabel}
        onClick={onNext}
      >
        ›
      </button>
    </div>
  );
}
