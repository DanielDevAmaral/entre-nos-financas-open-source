# Plano de migração de arquitetura

Status: proposto (2026-11-20). Critérios: YAGNI, manutenibilidade, cada PR reversível isoladamente.

## Princípios

- **Mover ≠ refatorar.** Cada PR ou só move arquivos, ou só muda código.
- Testes, typecheck e lint verdes em todo passo; contrato HTTP inalterado.
- Pasta nova só com ≥3 arquivos que já pertençam a ela. Sem barrels (`index.ts`).
- Começar **depois** do merge da branch `feat/tailwind-daisyui`.

## Achados da revisão (blast radius)

1. **Duas rotas quebradas hoje:** `events/rename` (`app/api/[...path]/route.ts:528`) e `accounts/rename` (`:536`) têm handler, mas não estão no allowlist de `src/server/api-policy.ts` → 404. A UI as chama (`app/family-movements.tsx:825`, `app/family-banks.tsx:100`).
2. **No `route.ts`, a ordem dos `if`s define o nível de acesso:**
   - `cron/reminders` roda antes do pipeline.
   - Rotas antes da linha 378 não exigem sessão.
   - Rotas antes da linha 460 escapam da guarda de leitor (`mutating && role === "reader"` → 403).
3. **Os rate limits casam strings de rota fixas** em `src/server/rate-limit.ts` (`limitClient`, `limitUser`).
4. **Rota com segmento dinâmico:** `imports/:uuid[/review|account|confirm]`, casada por `segments` no `route.ts` e por regex no `api-policy.ts`.
5. **Respostas não-JSON:** foto binária, downloads `export*` com `Content-Disposition` e multipart em `planning/import` e `imports/preview`.
6. **`UserError` vive em `src/server/imports.ts:111`** e é importado por quase todo o servidor.
7. **Path aliases quebram testes e scripts:** `node --experimental-strip-types` ignora `paths`, e há mais de 300 imports diretos de `src/` em `tests-js/` e `scripts/`.
8. **O acoplamento muda os agrupamentos:**
   - `banks` e `income-*` estão fortemente acoplados.
   - `future-*` consome a projeção.
   - `help.ts` depende de `judite-tools*`, `chat-*` e `llm`.
9. **Mover o Python quebra cinco pontos:**
   - `vercel.json` (`includeFiles: tools/**`)
   - o spawn `python -m tools.importar` (`src/server/imports.ts:170`)
   - `tests/test_private_parser.py`
   - a CI (`.github/workflows/security.yml`)
   - `scripts/package-source.mjs` e `.vercelignore`
10. **A ordem do CSS importa:**
    - `app/styles.css` importa `globals`, `family`, `ds/ds-extra` e `future/future.css` em `layer(legacy)`.
    - É essa camada que faz o daisyUI vencer na cascata.
11. **`app/button.tsx` não é duplicata pura:** aceita `variant="default"` (equivale a `secondary`). Cerca de 38 arquivos o importam; 3 importam `ds/button` direto.
12. **Rotas `preview-*` são públicas** e nada em produção as importa; só há comentários citando-as.
13. **Nomes iguais em `src/server` e `src/domain`** (`bank-analysis`, `card-cycle`, `card-competence`, `insights`, `help`, `preferences`, `projection`): `sed` não é seguro para reescrever os imports.

## Fase 0: correções e rede de segurança

- [ ] Corrigir as rotas `events/rename` e `accounts/rename` (allowlist), com teste.
- [ ] Teste de snapshot da matriz atual: rota × método × nível de auth × bloqueio de leitor × rate limit.
- [ ] `.gitignore`: trocar `.impeccable/review/` por `.impeccable/`.
- [ ] Testes que escrevem em `work/` passam a usar `os.tmpdir()`:
  - `tests-js/chat-history.test.ts`
  - `tests-js/security.test.ts`
  - `scripts/test-http.mjs` (conferir)
- [ ] Typecheck verde (erros pendentes em `simulator-verdict`).

## Fase 1: tabela de rotas (mantém o catch-all)

O pipeline compartilhado justifica manter o catch-all. Extrair só o despacho.

```ts
type Route = {
  method: "GET" | "POST";
  pattern: string; // "banks/renew", "imports/:id/confirm"
  auth: "none" | "optional" | "session" | "writer";
  rateLimit?: string;
  bodyLimit?: number;
  handler: (ctx: { request: Request; db; user; token; params; requestId }) => Promise<Response>;
};
```

- `app/api/[...path]/route.ts` fica com:
  - os exports `dynamic`, `runtime` e `maxDuration` (o Next só os lê ali);
  - os headers `X-Request-Id` e `Cache-Control`;
  - um único `try/catch` mapeando erros.
- `cron/reminders` continua como caso especial, antes do pipeline.
- `src/server/http/pipeline.ts`: `assertLocal`, `identity`, guarda de auth e leitor e rate limit, tudo dirigido pelos metadados da entrada.
- Tabelas por feature em `src/server/<feature>/routes.ts`, agregadas em `src/server/http/route-table.ts`.

Passos (um PR cada):

1. Tipo `Route` e tabela; `handleRequest` consulta a tabela e cai nos `if`s antigos quando não acha. Teste: tabela ⊆ allowlist.
2. `banks/*`, `cards/*`, `income/*`, `investments`, `imports/:id/*`.
3. `family/*`, `future/*`, `budgets/*`, `recurrences*`.
4. `events/*`, `categories/*`, `accounts/*`, `exports`, `planning/*`.
5. `auth/*`, `admin/*`, `profile/*`, `help*`, `family/sobra-paths`, **juntos**: são os que ficam antes das guardas de sessão e de leitor.
6. Remover o fallback. Derivar `allowedMethods` (ciente de padrões) e os rate limits da tabela. Manter verdes os testes de `allowedMethods` em `hardening`, `recurrence-match` e `budget-reference`.

## Fase 2: `src/server` por domínio (só mover)

Pré-requisito: extrair `UserError` e os outros erros compartilhados para `src/server/errors.ts`.

| Pasta | Conteúdo |
|---|---|
| `core/` | `db`, `postgres`, `migration`, `backup`, `auth`, `errors` |
| `http/` | `http`, `api-policy`, `csp`, `rate-limit`, `pipeline`, `route-table` |
| `banks/` | `banks`, `bank-*`, `pluggy`, `imports`, `pending`, `income-*` |
| `cards/` | `cards`, `card-*`, `manual-cards` |
| `recurrence/` | `recurrence-*` |
| `projection/` | `projection*`, `projection-reads-*`, `future*`, `reserve*` |
| `judite/` | `judite-tools*`, `chat-*`, `llm`, `assisted`, `ai-assistant-memories`, `help*`, `context-notes`, `copilot-reads` |

- O resto fica na raiz de `server/`.
- `db.ts` e `postgres.ts` ficam na mesma pasta, porque `db.ts` faz `import("./postgres.ts")`.
- Ferramenta: ts-morph ou o "mover arquivo" do editor, **não `sed`** (a profundidade dos `../` muda e há nomes iguais entre `server` e `domain`). Atenção ao `proxy.ts`, que importa sem extensão.
- Fazer num único PR, logo após o merge do daisyUI, sem outras branches abertas.

## Fase 3: `src/domain/projection/`

- Mover só os `projection-*`. `reserve.ts` e `reserve-suggestion.ts` ficam onde estão.

## Fase 4: `app/` (após o daisyUI)

- [ ] Apagar `app/preview-*` e limpar os comentários que os citam:
  - `app/projection-view.ts`
  - `app/month/*`
  - `app/lib/dates.ts`
  - `src/server/projection.ts:116,258`
- [ ] Telas `family-*.tsx` → pastas de feature (padrão de `app/budgets/` e `app/fixed/`). Sem `page.tsx` nessas pastas; use o prefixo `_` se quiser garantia.
- [ ] Button:
  1. trocar `variant="default"` por `secondary`;
  2. apontar os imports para `app/ds/button`;
  3. apagar `app/button.tsx`.
  - Repetir o diff com `field.tsx` e `collapsible.tsx`.
- [ ] CSS: consolidar mantendo tudo dentro de `layer(legacy)` e na mesma ordem. O `@source` em `styles.css` varre `app/`.

## Cortado (YAGNI)

- Mover o Python para `python/`: custo alto, ganho estético. A Vercel exige `api/` e `requirements.txt` na raiz.
- Renomear `tests-js/` para `tests/`: dependia do item anterior.
- Path aliases.
- Rotas de arquivo do Next por endpoint, camadas repository/service e monorepo.

## Segundo momento (fora deste plano)

- Tipos separados: os `*Wire` que a UI importa de `src/server` vão para `src/server/<feature>/types.ts` (com `import type`). Criar `src/contracts/` só se surgir outro consumidor.
- Telas finas: `<feature>-screen.tsx` fica só com a composição, e os dados vêm de `use-<feature>.ts`. Começar por movements, banks e chat, oportunisticamente.

## Depois de cada fase

- Atualizar os caminhos citados em `docs/SPEC-*` e `docs/HANDOVER-*`.
