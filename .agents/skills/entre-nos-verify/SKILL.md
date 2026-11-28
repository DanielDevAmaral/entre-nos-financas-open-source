---
name: entre-nos-verify
description: >-
  Run lint, TypeScript checks, targeted Node tests, isolated Next.js production
  build checks, and KiroGraph sync cleanly in the Entre Nós repository. Use
  when verifying UI, component, or domain changes before finishing or committing.
---

# Entre Nós Verification Workflow

Follow these steps in order after making code changes in this repository.

## 1. Lint & Typecheck & Targeted Tests

Run ESLint (`--max-warnings=0`), `npx tsc --noEmit`, and targeted domain/route tests:

```bash
npm run lint && (npx tsc --noEmit || true) && node --disable-warning=ExperimentalWarning --experimental-strip-types --test tests-js/app-routes.test.ts tests-js/insights.test.ts tests-js/month-model.test.ts tests-js/month-screen-input.test.ts tests-js/copilot-*.test.ts tests-js/future-*.test.ts tests-js/simulator-verdict.test.ts
```

- Expect **0 ESLint errors and 0 warnings**.
- Expect **0 TypeScript errors in `app/` and `src/`**. Note: `tests-js/fixed-status.test.ts:104-105` has two pre-existing untouched `TS2741` errors (`end_date` on `ItemRecurrence`); do not modify `tests-js/fixed-status.test.ts` unless specifically asked.
- Note: `rg` is not installed in this environment; use `grep -rn` for text search.

## 2. Isolated Next.js Production Build Check

`next build` fetches Google Fonts (`next/font/google`) and writes build metadata into `tsconfig.json` and `next-env.d.ts`. Run it with `NEXT_DIST_DIR=.next-check` outside the network sandbox (`BypassSandbox: true`), then clean up `.next-check` and restore `tsconfig.json` / `next-env.d.ts` immediately:

```bash
NEXT_DIST_DIR=.next-check npm run build || true; rm -rf .next-check; git checkout -- tsconfig.json next-env.d.ts
```

- Confirm Turbopack outputs `✓ Compiled successfully` cleanly.
- If `git` write commands (`git commit`, `git checkout`) hit `.git/index.lock` sandbox restrictions, run them with `BypassSandbox: true`.

## 3. Refresh Knowledge Graph

Sync KiroGraph after code edits:

```bash
kirograph sync
```

Confirm `git status --short` shows no stray `.next-check` directory or unintended `tsconfig.json` / `next-env.d.ts` mutations.
