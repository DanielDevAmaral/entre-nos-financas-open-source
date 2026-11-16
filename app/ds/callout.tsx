"use client";
import { IconBadge } from "./icon-badge";
import type { ReactNode, Toned } from "./shared";
import { cx, daisyTone, toneAttr } from "./shared";

type CalloutProps = Toned & {
  /** Glifo/ícone da marca (emoji/SVG). */
  icon: ReactNode;
  title: string;
  /** Linha de apoio entre o título e o corpo. */
  meta?: string;
  /** Corpo do aviso. */
  children?: ReactNode;
  /** Bloco <details> opcional no rodapé. */
  details?: ReactNode;
};

/**
 * Superfície tonal com marca. Porta do Callout do ds-kit. Reusa o IconBadge
 * (DRY); o tom do badge segue o data-tone do próprio .ds-callout via CSS.
 */
export function Callout({ icon, title, meta, tone, children, details }: CalloutProps) {
  return (
    <section
      className={cx(
        "ds-callout alert alert-soft items-start",
        tone && daisyTone[tone] && `alert-${daisyTone[tone]}`,
      )}
      {...toneAttr(tone)}
    >
      <IconBadge icon={icon} tone={tone} />
      <div>
        <h3>{title}</h3>
        {meta ? <p className="ds-callout-meta">{meta}</p> : null}
        <p>{children}</p>
        {details}
      </div>
    </section>
  );
}
