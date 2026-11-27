# Spec: enriquecer a Judite com segurança (insights, metas, diagnóstico, proatividade)

## Contexto

A Judite (assistente de chat em `src/server/help.ts`) hoje só lê uma fração pequena dos dados da família (itens de rotina, investimentos, orçamento, resumo do mês) e só propõe 4 tipos de ação de escrita (`plan_create`, `plan_edit`, `plan_status`, `event_create`), sempre via prévia-confirmada.

O objetivo é torná-la uma assistente financeira pessoal mais completa: responder com mais profundidade (tendências, categorias, progresso de metas), propor novas ações (criar/contribuir para metas), e — o pedido central — conversar sobre objetivos e devolver um plano concreto ("guarde R$X/mês até Y", "e se eu cortasse Z?"), além de avisar proativamente (não só responder quando perguntada).

**Investigação no código (dois agentes de exploração + leitura direta dos arquivos-fonte) confirmou que quase toda a matemática e os motores de escrita necessários já existem, testados, em uso por outras partes do app.** A regra de segurança que guia toda a spec: **a Judite nunca calcula dinheiro — ela só narra números que código determinístico já existente calculou**, e toda escrita continua exigindo prévia + confirmação explícita (padrão já estabelecido em `chat-actions.ts`).

Motores a reaproveitar (zero matemática nova):
- `src/server/insights.ts` → `readInsights()` — tendência de gastos, categorias, lugares frequentes.
- `src/server/reserves.ts` → `listGoals()` — progresso de metas (`saved_cents = verified_cents + declared_cents`).
- `src/domain/future-months.ts` (puro, sem DB) + `src/server/future-plan.ts` → `readFuture()` — o motor "Futuro": `neededMonthly()` (quanto guardar/mês pra bater meta até data), `applyScenario()`/`projectFuture()`/`compareFuture()`/`describeScenario()` (simulação "e se"). Hoje só chamado no client (`app/future/future-context.tsx`); são funções puras, chamáveis igualmente no servidor.
- `src/server/notifications.ts` → pipeline de push já existente (VAPID, opt-in por dispositivo, throttle diário).

Escopo já decidido: a Fase 3 (diagnóstico) **inclui** simulação "e se eu cortasse X" (não só o cálculo-base de "quanto guardar").

---

## Fase 1 — Fatos de leitura (zero escrita, risco mínimo)

**Objetivo:** novos fatos RAG (convenção `T1`/`P1`/`C1`/... já usada em `src/domain/retrieval.ts`) surfaceando `readInsights`/`listGoals`, sem nenhuma escrita.

1. **`src/domain/retrieval.ts`**: extrair a lógica de regex inline (`food`/`investment`/`bills`/`history`/`plan`) para uma função exportada `classifyQuestion(question): {food, investment, bills, history, plan, insights, goals}` — mesmas regexes, mais duas novas (`insights`: tendência/média/poupança/evolução; `goals`: objetivo/meta/guardar para/prazo/reserva — overlap intencional com `investment` em "reserva", ok porque os fatos se rotulam de forma diferente). `retrieveFacts` passa a chamar essa função.
2. Novos fact IDs em `retrieveFacts`:
   - **`E1`** "Evolução de gastos" — de `insights.summary` (médias, melhor mês, meses negativos).
   - **`D1`** "Categorias de despesas" — top 5 de `insights.categories.month`/`.lastMonth`.
   - **`L1`** "Lugares frequentes" — top 5 de `insights.places.year`, só o campo `label` já redigido (nunca `merchant` bruto).
   - **`M1`** "Metas e reservas" — de `listGoals()`: `name, target_cents, saved_cents, verified_cents, declared_cents, deadline_month, status, has_location` (não incluir `id` nem `location` cru).
3. Novo arquivo puro **`src/domain/insights-facts.ts`**: `insightsContext(insights: Insights, opts?): InsightsContext` — só seleciona/trunca (top-N) e converte bigint→string; nunca dumpar `months`/`categoryMonths`/`days`/`balance` brutos (arrays grandes).
4. **`src/domain/help.ts`**: adicionar `insights?: InsightsContext` e `goalList?: {...}[]` a `HelpContext`.
5. **`src/server/help.ts`** (`askHelp`): calcular `classifyQuestion(input.question)` uma vez; dentro do `Promise.all` existente, buscar `readInsights(db,user,{today})` só se `cq.insights`, e **`listGoals(db,user)` (nunca `readReserves`, que chama `ensureFirstGoal` e grava um registro padrão — isso seria uma escrita não controlada disparada por uma pergunta qualquer)** só se `cq.goals`.
6. Prompt (`chatPayload`/`externalPayload` em `src/server/help.ts`): acrescentar frase avisando que `E1`/`D1`/`L1` misturam confirmado + pendente do banco (fonte de `readInsights`, diferente de `T1`/`H1` que são `confirmed_only`), e que `M1.saved_cents = verified_cents + declared_cents` (declarado não é confirmado pelo banco) — nunca somar `M1` a `I1` (investimento é outra coisa).

**Testes**: estender `tests-js/rag-provider.test.ts` com fixtures de `HelpContext.insights`/`goalList`; verificar truncagem top-N, ausência de `merchant` cru, e que uma pergunta só de "plano"/"comida" continua retornando exatamente os mesmos fatos de hoje (não regressão). Teste de integração em `tests-js/chat-actions.test.ts`: pergunta de insights não deve criar linha em `goals` (confirma que `listGoals`, não `readReserves`, foi usado).

---

## Fase 2 — Ações de escrita: `goal_create`, `goal_contribute`

**Objetivo:** dois novos tipos de ação no catálogo do chat, reaproveitando `createGoal`/`addMovement`, seguindo **exatamente** o padrão já usado por `plan_create`/`event_create`.

### Refatoração pré-requisito (extração mecânica, sem mudança de comportamento)
`src/server/reserve-goal.ts`'s `createGoal` e `src/server/reserve-movements.ts`'s `addMovement` hoje abrem sua própria transação. O padrão correto a seguir é o de **`createManualEventTx`** (`src/server/manual.ts:21`) e **`saveItemTx`** (`src/server/routine.ts:196`) — **não** o de `savePlanTx` (que recebe dados já convertidos/tipados; esse não é o padrão usado pelo dispatch do chat). Ou seja, a função `*Tx` deve receber `raw: unknown` e fazer seu próprio `schema.strict().parse(raw)` + conversões (`money()`, `dateOnly()`) internamente — exatamente o corpo que `createGoal`/`addMovement` já têm hoje, só tirando o `canWrite()` e o `asUser(...)` de fora:

```ts
// reserve-goal.ts
export async function createGoal(db: Database, user: Identity, raw: unknown) {
  canWrite(user);
  return asUser(db, user.userId, (tx) => createGoalTx(tx, user, raw));
}
export async function createGoalTx(tx: Transaction, user: Identity, raw: unknown) {
  // corpo atual de createGoal a partir do createSchema.parse(raw), sem canWrite/asUser
}
```
Mesma extração em `reserve-movements.ts` para `addMovement`/`addMovementTx`.

Isso simplifica o dispatch em `resolveAction` (`src/server/chat-actions.ts`): **nenhuma conversão manual de bigint é necessária ali** — `p.data` continua sendo o payload "cru" (strings decimais, datas ISO) salvo em `chat_actions.payload`, e as `*Tx` fazem a validação/conversão, igual já acontece com `saveItemTx(tx,user,p.data)`/`createManualEventTx(tx,user,p.data)` hoje.

### `src/server/chat-actions.ts`
1. Exportar o helper de referência hoje inline em `proposeAction`: `export function resolveRef<T>(value, prefix, values: T[]): T`.
2. `ChatCatalog` ganha `goals: {id,name,location,status,target_cents,saved_cents}[]`. `actionCatalog()` expõe `g0,g1,...` (nunca `id`/`location` cru pro modelo).
3. `chatIntent` (união discriminada) ganha:
   ```ts
   z.object({ type: z.literal("goal_create"), name: z.string().trim().min(1).max(80),
     target_cents: amount, deadline_month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).nullable() }).strict(),
   z.object({ type: z.literal("goal_contribute"), target: z.string(),
     kind: z.enum(["deposit","withdrawal"]), amount_cents: amount, date: z.string() }).strict(),
   ```
4. `proposeAction` — novos ramos:
   - `goal_create`: checa duplicata por nome no catálogo (como `plan_create`); `payload.data = {name, target: plainMoney(target_cents), deadline_month}` (mesma shape que `createSchema` espera cru); `view.title = "Criar objetivo"`.
   - `goal_contribute`: resolve `target` via `resolveRef(a.target,"g",c.goals)`; **falha rápido se `goal.location === null`** (pede pra pessoa dizer onde o dinheiro fica, antes de criar a prévia — a checagem real de segurança continua dentro de `addMovementTx`, isso é só UX); `payload.data = {goal_id: goal.id, kind: a.kind, amount: plainMoney(amount_cents), date}` (shape cru de `movementSchema`); **nunca aceitar `bank_transaction_id`** no schema do chat.
5. `resolveAction` — bloco de lock+duplicata antes do dispatch (mesmo estilo de `plan`/`event`):
   - `goal_create`: lock em `familyId+"goal"+name.toLowerCase()`; duplicata = `SELECT id FROM goals WHERE household_id=$1 AND lower(name)=lower($2) AND status='active'`.
   - `goal_contribute`: lock em `familyId+goal_id+kind+date+amount`; duplicata = linha igual (mesmo goal/kind/date/cents) em `reserve_movements` não anulada.
   - Dispatch ganha dois ramos: `: p.operation === "goal_create" ? await createGoalTx(tx, user, p.data) : p.operation === "goal_contribute" ? await addMovementTx(tx, user, p.data) : null`.

### `src/server/help.ts`
Quando `input.chat`, sempre montar `catalog.goals` (status `active`, truncado a 20) — independente do gate de leitura da Fase 1, porque a pessoa pode pedir uma ação sem a pergunta "parecer" sobre metas.

### Prompt
Acrescentar as duas novas ações na lista "Actions permitidas" de `chatPayload` + instrução: usar sempre a referência do catálogo (`g0`...), nunca propor `goal_contribute` só porque a pessoa perguntou quanto já guardou (isso é leitura/`M1`, não ação).

**Testes** (`tests-js/chat-actions.test.ts`, mesmo estilo — DB real via pglite, sem mocks exceto `fetch`): confirmação atômica idempotente (`Promise.all` dupla confirmação), duplicata por nome/por movimento, rejeição de `goal_contribute` sem `location`, isolamento por família/papel, e regressão (chamar `createGoal`/`addMovement` fora do chat continua igual pós-refatoração).

---

## Fase 3 — Diagnóstico conversacional + simulação "e se"

**Objetivo:** (a) fato de leitura narrando quanto guardar/mês por meta com prazo; (b) simulação estruturada de cenário ("e se eu cortasse/pausasse/tivesse um imprevisto"), sem nenhuma escrita.

### Decisão de design: simulação NÃO passa por `proposeAction`/`chat_actions`
Diferente de `goal_create`/`goal_contribute`, uma simulação não grava nada — não existe "confirmar" com sentido. Forçá-la pelo fluxo de prévia exigiria um 5º valor de `status` (hoje são só 4, renderizados por um mapa fixo em `app/family-chat.tsx`) ou um "confirma" que não faz nada — ambos semanticamente errados, além de poluir `chat_actions`/auditoria com linhas que nunca podem ser confirmadas em algo real. **Decisão: schema separado, caminho de código irmão dentro de `askHelp`, resultado vira texto (`answerText`), `action` fica `null`.**

1. **`src/domain/future-months.ts`**: `monthsBetween` hoje é `const monthsBetween = (a,b) => monthIndex(b) - monthIndex(a)` (linha ~219, não exportada) — mudar para `export const monthsBetween = ...` (só visibilidade, sem mudar comportamento; já é usada internamente por `compareFuture`).
2. Novo arquivo puro **`src/domain/future-facts.ts`**: `buildGoalNeedFacts(input: FutureInput): GoalNeedFact[]` — para cada meta com `deadlineMonth`, calcula `months = monthsBetween(input.startMonth, g.deadlineMonth)` e usa `neededMonthly(target, saved, months)` (já existe, pura, testada). **Cuidado verificado no código-fonte**: `neededMonthly` devolve `0n` tanto quando a meta já foi atingida quanto quando o prazo já passou — tratar como `overdue: true, needed_monthly_cents: null` quando `months <= 0 && target > saved` (nunca reportar `"0"` nesse caso, que soaria como "nada mais a fazer").
3. **`src/domain/retrieval.ts`**: `classifyQuestion` ganha `future` (gatilho: "preciso guardar", "até quando", "simula", "e se", "cortar"). Novo fato **`F1`** "Necessidade mensal por objetivo", com flags `is_a_projection_not_a_promise: true`.
4. **`src/server/help.ts`**: quando `cq.future || cq.goals`, chamar `readFuture(db,user,{})` uma vez, guardar `{input,result}` no escopo da função (reaproveitado pela simulação, ver abaixo), preencher `context.futureGoalNeeds = buildGoalNeedFacts(future.input)`.
5. Novo arquivo **`src/server/future-simulate.ts`**:
   - `scenarioIntent` (zod, schema **separado** de `chatIntent`, sem literais de `type` em comum): campos opcionais `everyday_weekly_cents`, `contributions[]` (`{goal, from_month, months, amount_cents}`), `pauses[]` (`{goal, from_month, months}`), `shocks[]` (`{kind:"despesa"|"receita", month, months, amount_cents, label}`) — pelo menos um obrigatório. **Fora do v1, deliberadamente**: `newGoals`, `purchases`, `freedTo` (menor valor/maior risco de referência inventada — cartão sem catálogo hoje).
   - `toScenario(raw, catalog.goals): Scenario` — resolve cada `goal` via `resolveRef` (reaproveitado da Fase 2, `chat-actions.ts`), converte cents-string → bigint direto (sem `plainMoney`, convenção diferente do goal_contribute — documentar isso com um comentário pra não ser "corrigido" por engano).
   - `narrateScenario(describe: string[], diff: DiffItem[]): string` — monta texto com aviso explícito de abertura ("simulação, nada foi salvo"), usando só `describeScenario()`/`compareFuture()` (já existentes/testados) — nunca formatar um campo de `FutureRow` à mão.
   - `simulateScenario(db, user, opts, catalog, raw, cached?)`: `readFuture` (ou reusa `cached`) → `applyScenario` → `projectFuture` → `compareFuture` → `narrateScenario`. Tudo com as funções puras de `future-months.ts`; zero lógica nova de dinheiro.
6. **`src/server/help.ts`** — dentro do bloco `if (input.chat)`, antes de chamar `proposeAction`: tentar `scenarioIntent.safeParse(reply.action)` primeiro; se for válido, chamar `simulateScenario(...)` e usar o texto retornado como `answerText`, deixando `action` como estava (não propor nada); só se não for uma simulação, seguir o fluxo atual de `proposeAction`.
7. Prompt: parágrafo **separado** da lista de ações (pra não confundir com algo que grava), explicando os únicos campos aceitos e deixando explícito: **"Futuro" não rastreia categoria** — se a pessoa pedir corte numa categoria específica, a resposta honesta é apontar pros fatos `D1`/`L1` (Insights) ou pedir que declare um novo valor semanal de dia a dia (`everyday_weekly_cents`), nunca fingir simular por categoria.

**Testes**: unitários puros para `toScenario`/`narrateScenario`/`buildGoalNeedFacts` (incluindo o caso `overdue` acima); integração em `tests-js/chat-actions.test.ts` (DB real) confirmando que uma simulação **não** altera `chat_actions`/`goals`/`reserve_plans`/`reserve_movements` antes/depois, e que o texto inclui o aviso "nada foi salvo".

---

## Fase 4 — Proatividade (notificações)

**Objetivo:** corpo do push por motivo, sem reescrever o pipeline.

1. **`src/server/notifications.ts`**: a query em `sendMemberReminders` que faz `UPDATE push_subscriptions ... RETURNING s.id,s.endpoint,s.keys` já tem 4 condições `OR`'d num único `WHERE`. Adicionar ao `RETURNING` um `CASE` (mesma ordem de prioridade) que devolve qual delas disparou (`'items'|'card_manual'|'card_bank'|'card_cycle'`) como coluna `reason` — sem criar predicado novo, só expor qual já bateu.
2. `deliver()` troca o `body` fixo por um mapa `BODY: Record<string,string>` indexado por `reason` (default `'items'` se ausente, como no `testPush`).
3. **Opcional/depois das Fases 1-2 estarem testadas**: um segundo passo em `sendMemberReminders`, só para usuários que a query acima não disparou, usando `listGoals` (Fase 1) + `monthsBetween` (agora exportado, Fase 3) pra detectar meta com prazo em ≤1 mês e saldo insuficiente → motivo `goal_deadline`. Não duplicar a aritmética de `goalBalance` em SQL.

**Testes**: `tests-js/notifications.test.ts` (não existe ainda — criar), DB real, uma condição verdadeira por vez, mockando o envio do `webpush` pra capturar o `body` enviado e checar contra o mapa.

---

## Ordem de execução recomendada

1. **Fase 1** — zero escrita, estabelece `classifyQuestion` e o padrão "fato compacto puro" que as outras fases reaproveitam; descobre e evita a armadilha `readReserves` vs. `listGoals`.
2. **Fase 2** — depende só da Fase 1 para o padrão de extensão; introduz `ChatCatalog.goals`/`g0`-refs/`resolveRef` exportado, que a Fase 3 reaproveita para resolver metas com segurança.
3. **Fase 3** — maior complexidade e maior valor; depende do catálogo de metas da Fase 2 e do fato `M1`/padrão de fato puro da Fase 1 já estarem testados em produção antes de empilhar a lógica nova (narração + mapeamento de cenário).
4. **Fase 4** — menor e mais isolada; a parte obrigatória (1-2) pode entrar em qualquer momento; a parte opcional (3) só depois de 1 e 2 estarem mescladas.

## Arquivos críticos
`src/server/help.ts`, `src/domain/retrieval.ts`, `src/domain/help.ts`, `src/server/chat-actions.ts`, `src/domain/future-months.ts`, `src/server/future-plan.ts`, `src/server/reserve-goal.ts`, `src/server/reserve-movements.ts`, `src/server/reserves.ts`, `src/server/insights.ts`, `src/server/notifications.ts`.

## Verificação end-to-end
- `npx tsc --noEmit` depois de cada fase.
- `node --disable-warning=ExperimentalWarning --test --test-concurrency=2 --experimental-strip-types tests-js/*.test.ts` — suíte completa deve passar (a falha pré-existente em `runtime-administration.test.ts` já é conhecida e não relacionada a este trabalho).
- Teste manual guiado (dev server): habilitar `AI_PROVIDER`, abrir o chat da Judite, perguntar algo de cada fato novo (tendência, metas, "quanto preciso guardar", "e se eu pausasse o aporte de X por 2 meses"), confirmar que nenhuma simulação grava nada (checar `goals`/`reserve_movements` antes/depois) e que uma ação real (`goal_create`/`goal_contribute`) aparece como prévia e só grava após "Confirmar".
