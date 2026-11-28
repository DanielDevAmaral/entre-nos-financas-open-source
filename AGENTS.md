# Entre Nós — Workspace Rules

## Product & UX Philosophy
- **Beginner-first `pt-BR` clarity**: Design for people with little to no personal-finance background. Avoid accounting jargon, duplicate summaries across screens, and defensive footnote walls.
- **Guided progressive disclosure**: Prefer focused topic hubs (`TopicHub`), accordions (`AccordionGroup`), and on-demand/progressive reveals (`ProgressiveReveal`) over dumping every chart and ledger at once.
- **Concrete values first**: Lead with direct `R$` amounts and clear states (e.g. `Contabilizado`, `Marcado sem extrato`, `Vincular`) rather than abstract ratios or multi-line accounting splits. Always respect the `hidden` privacy veil.
- **Scope boundaries**: Do NOT alter `src/server/*`, `docs/*`, `app/preview-*/*`, or existing tests in `tests-js/*` unless explicitly asked. Preserve pure domain/view-model exports tested by `tests-js/`.

## Component & Design System Standards
- **Standalone DS primitives**: Every new generic UI component MUST live in `app/ds/`, be standalone, thin, reusable, and customizable via props (zero coupling to session context, app hooks, or domain singletons), and be re-exported from `app/ds/index.ts`.
- **Visual language (Crisp Fintech Editorial)**: Use Tailwind v4 utilities with `--ui-*` tokens (`bg-surface`, `bg-surface-2`, `border-border`, `text-ink`, `text-muted`, `font-numeric tabular-nums`). Match existing `Panel` / `RowList` 1px hairline borders and soft tonal icon chips — avoid thick colored side borders (`border-l-[3px]`). Never use DaisyUI classes.
- **Preserve existing components**: Do NOT delete existing UI component files when hiding, replacing, or reorganizing sections unless the user explicitly asks to remove dead code.

## Tailwind v4 & React 19 Guardrails
- **CSS `@layer` order (`app/styles.css`)**: Maintain `@layer theme, base, components, utilities;`. Component stylesheets (`ds-extra.css`, `future.css`) must sit in `layer(components)`, and `@layer base` must preserve explicit button/border resets.
- **Zero hydration errors**: Never place `<div>`, `<ul>`, `<dl>`, or `<p>` inside `<p>`, and never nest interactive `<button>` or `<a>` inside `<button>`. Wrap button internals in `<span>` only.
- **StrictMode-safe animations**: In `requestAnimationFrame` / timer hooks (like `useExpandHeight` or `ProgressiveReveal`), commit state/refs inside callbacks (not before scheduling) and always clean up in effect teardown. Respect `prefers-reduced-motion: reduce`.
