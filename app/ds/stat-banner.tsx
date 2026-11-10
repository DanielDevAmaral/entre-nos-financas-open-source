"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, Toned } from "./shared";
import { cx, toneAttr } from "./shared";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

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
  /** Rótulo pequeno em caixa alta acima do valor. */
  eyebrow?: string;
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
  // Altura do wrap em px, sempre numérica (nunca "none"/auto): abrir e
  // fechar viram o mesmo movimento espelhado, 0<->scrollHeight. "none" nunca
  // entra aqui — "none -> 0" não interpola (não é um comprimento), só pula.
  // "grid-template-rows: 0fr -> 1fr" também não serve: um grid intrínseco
  // (sem altura definida do pai) resolve QUALQUER fr > 0 pro tamanho máximo
  // do conteúdo — 0.001fr já vale 100%, "transita" num pulo só (confirmado
  // medindo getBoundingClientRect().height quadro a quadro). E <details>
  // nativo também foi descartado: mesmo com display:block forçado no filho
  // (vencendo a regra UA de esconder conteúdo fechado), o toggle do [open]
  // sozinho — sem eu mexer em mais nada — já travava a altura renderizada no
  // valor antigo pro lado de fechar (confirmado isolando: a MESMA animação
  // funciona perfeita se eu nunca toco em details.open de novo). Browsers
  // recentes têm um mecanismo interno pro conteúdo de <details>
  // (::details-content) que decide sozinho como fechar, por cima de
  // qualquer CSS de autor — por isso o gatilho agora é <button> comum.
  const [maxH, setMaxH] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const contentId = useId();

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const target = open ? el.scrollHeight : 0;
    if (prefersReducedMotion()) {
      setMaxH(target);
      return;
    }
    // Primeiro o valor de PARTIDA (o que já tinha, só reafirmado), o alvo só
    // no próximo quadro — dá pro navegador "notar" os dois valores em
    // commits separados e interpolar entre eles, em vez de só aplicar o
    // valor final direto (que não dispara transição nenhuma sozinho).
    setMaxH(open ? 0 : el.scrollHeight);
    const raf = requestAnimationFrame(() => setMaxH(target));
    return () => cancelAnimationFrame(raf);
  }, [open, openCount]);

  const top = (
    <>
      <div className="ds-stat-top">
        <span className="ds-eyebrow">{eyebrow ?? ""}</span>
        {trailing}
      </div>
      <div className={cx("ds-value", title && "title", neg && "is-neg")}>{value}</div>
      {caption != null ? <p className="ds-caption">{caption}</p> : null}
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
      <div id={contentId} className="ds-stat-expand-wrap" style={{ maxHeight: maxH }}>
        <div className="ds-stat-expand-body" key={openCount} ref={bodyRef}>
          {expand.content}
        </div>
      </div>
    </section>
  );
}
