"use client";
import { useId, useState } from "react";
import type { ReactNode, Toned } from "./shared";
import { cx, toneAttr } from "./shared";
import { useExpandHeight } from "./use-expand-height.ts";

type ProgressRailProps = Toned & {
  /** Percentual 0..100. É DADO -> a largura vai inline via style (a cor vem do
   *  tom/token no CSS, nunca inline). */
  pct: number;
};

/**
 * Trilha de progresso. Átomo LOCAL do StatBanner (único consumidor). A cor é
 * resolvida por data-tone no CSS; só a largura (dado) é inline.
 */
function ProgressRail({ pct, tone }: ProgressRailProps) {
  const width = Math.max(0, Math.min(100, pct));
  return (
    <div
      className="ds-rail"
      role="progressbar"
      aria-valuenow={width}
      aria-valuemin={0}
      aria-valuemax={100}
      {...toneAttr(tone)}
    >
      <div className="ds-rail__fill" style={{ width: width + "%" }} />
    </div>
  );
}

type StatBannerProps = {
  /** Rótulo pequeno em caixa alta acima do valor. ReactNode para caber um
   *  IconBadge junto do texto (ex.: GoalCard). */
  eyebrow?: ReactNode;
  /** Valor em destaque. ReactNode porque o chamador pode já formatar (MoneyText). */
  value: ReactNode;
  /** Usa a variante "title" (valor menor, multilinha). */
  title?: boolean;
  /** Texto de apoio abaixo do valor. */
  caption?: ReactNode;
  /** Percentual da trilha (0..100). Se não for null/undefined, renderiza a ProgressRail. */
  rail?: number | null;
  /** Tom da trilha. */
  railTone?: Toned["tone"];
  /** Slot à direita do eyebrow (chip, botão, etc.). */
  trailing?: ReactNode;
  /** Variante escura (hero). */
  inverted?: boolean;
  /** Marca o valor como negativo (cor). */
  neg?: boolean;
  /** Slot livre no rodapé do banner — sempre visível (ex.: a ressalva do
   *  porquê). Não confundir com `expand`, que é o conteúdo recolhido. */
  children?: ReactNode;
  /** Quando presente, o cartão inteiro vira um disclosure: tocar em qualquer
   *  parte (inclui `children`) revela `content` — o "como chegamos nesse
   *  número". `label` é o texto do gatilho, com a setinha ↓/↑ do CSS. Gatilho
   *  é um <button> com aria-expanded/aria-controls, não <details> nativo —
   *  ver comentário no corpo da função sobre por que <details> não dá pra
   *  animar aqui. `content` fica sempre no DOM (precisa pra medir a altura
   *  real em px); só a CHAVE do nó muda a cada abertura real, remontando-o
   *  pra tocar de novo as animações de entrada dos gráficos/barras lá
   *  dentro — sem isso elas tocariam só uma vez. */
  expand?: { label: ReactNode; content: ReactNode };
};

/**
 * Banner de métrica em destaque. Porta do StatBanner do ds-kit: compõe as
 * classes de family.css e delega a trilha à ProgressRail.
 */
export function StatBanner({
  eyebrow,
  value,
  title,
  caption,
  rail,
  railTone,
  trailing,
  inverted,
  neg,
  children,
  expand,
}: StatBannerProps) {
  const [open, setOpen] = useState(false);
  // Sobe a cada abertura real (não a cada re-render) pra virar a key do
  // conteúdo revelado — remonta só ELE (não o wrap que anima a altura),
  // reiniciando as animações de entrada de dentro a cada vez que abre.
  const [openCount, setOpenCount] = useState(0);
  // Altura animada: ver use-expand-height.ts (o porquê de px medido em vez
  // de grid 0fr->1fr ou <details> nativo, que não animam o fechar aqui).
  const height = useExpandHeight(open, openCount);
  const contentId = useId();

  const top = (
    <>
      <div className="ds-stat-top">
        <span className={cx("ds-eyebrow", !inverted && "stat-title whitespace-normal")}>
          {eyebrow ?? ""}
        </span>
        {trailing}
      </div>
      <div className={cx("ds-value", title && "title", neg && "is-neg")}>{value}</div>
      {caption != null ? <p className={cx("ds-caption", !inverted && "stat-desc whitespace-normal")}>{caption}</p> : null}
      {rail != null ? <ProgressRail pct={rail} tone={railTone} /> : null}
      {children ? <div className="ds-stat-slot">{children}</div> : null}
    </>
  );

  if (!expand) {
    return <section className={cx("ds-stat", inverted && "inverted")}>{top}</section>;
  }

  function handleToggleClick() {
    const nowOpen = !open;
    setOpen(nowOpen);
    if (nowOpen) setOpenCount((c) => c + 1);
  }

  return (
    <section className={cx("ds-stat", inverted && "inverted", open && "is-open")}>
      <button
        type="button"
        className="ds-stat-summary"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={handleToggleClick}
      >
        {top}
        <span className="ds-stat-expand-hint">
          {expand.label}
          <span className="ds-stat-expand-arrow" aria-hidden="true">
            ↓
          </span>
        </span>
      </button>
      <div
        id={contentId}
        className="ds-stat-expand-wrap"
        style={height.style}
        onTransitionEnd={height.onTransitionEnd}
      >
        <div className="ds-stat-expand-body" key={openCount} ref={height.bodyRef}>
          {expand.content}
        </div>
      </div>
    </section>
  );
}
