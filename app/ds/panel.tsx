"use client";
import type { ReactNode } from "./shared";

type PanelProps = {
  /** Título do cabeçalho. Sem title e sem meta, o cabeçalho é omitido. */
  title?: string;
  /** Texto auxiliar à direita do título. */
  meta?: string;
  /** Cor do dot ao lado do meta. É DADO (cor dinâmica), não tom semântico,
   *  então vai inline via style — único hex permitido aqui. */
  metaDot?: string;
  /** Remove fundo/padding (vira só um agrupador de seção). */
  flush?: boolean;
  children?: ReactNode;
};

/**
 * Cartão de seção com cabeçalho opcional. Porta do Panel do ds-kit: só compõe
 * as classes já existentes em family.css, sem inventar estilo.
 */
export function Panel({ title, meta, metaDot, flush, children }: PanelProps) {
  const head =
    title || meta ? (
      <div className="ds-panel-h">
        <h2>{title ?? ""}</h2>
        {meta ? (
          <span className="ds-panel-meta">
            {metaDot ? (
              // metaDot é cor de DADO -> só a cor do dot vai inline.
              <span className="ds-dot" style={{ background: metaDot }} />
            ) : null}
            {meta}
          </span>
        ) : null}
      </div>
    ) : null;
  return (
    <section
      className={
        flush
          ? "ds-panel flush"
          : "ds-panel rounded-box border border-base-300 bg-base-100 p-5 shadow-sm"
      }
    >
      {head}
      {children}
    </section>
  );
}
