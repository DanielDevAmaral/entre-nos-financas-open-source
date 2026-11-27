# SPEC: Judite mais funda, rota aberta mais solta, apelidos e respostas pelos princípios

Data: 23/11/2026. Continua `SPEC-JUDITE-LACUNAS.md` e aplica
`PRINCIPIOS-DECISAO-SOBRE-DINHEIRO.md`. Decisões fechadas em entrevista com a
Alexia no mesmo dia.

## Por que isso existe

- **Ela fala de categoria, não de compra.** Na conversa real, a resposta dizia
  "Compras pessoais com excesso de R$ 2.815,36" sem dizer o que tem dentro. A
  pessoa decide sobre uma loja, um app ou um destinatário de Pix, não sobre
  uma categoria. As ferramentas `detalhar_categoria` e `investigar_gastos`
  já trazem o que tem dentro, mas o modelo gasta as 5 chamadas antes de chegar
  lá. Princípio 7: contexto antes de conselho.
- **A rota aberta quase não é usada.** A Alexia vai usar a Judite sobretudo
  para perguntas abertas, e a lista de frases do detector deixa muitas delas
  na rota padrão, que responde raso. Duas perguntas reais de 23/11 ("análise
  detalhada do que está impactando minhas finanças", "estratégias para me
  manter dentro do planejado") caíram fora.
- **Não dá para saber o que respondeu.** A pessoa não vê se a resposta veio
  do modelo nem de qual, e com isso não sabe o quanto confiar nem o que
  comparar.
- **Pix sem nome é pergunta sem resposta.** "Quem é d0?" não ajuda. A casa
  sabe que a Fernanda é a faxina, mas o nome não pode ir ao provedor. Um
  apelido escolhido pela pessoa ("Faxina") resolve as duas coisas, e vale para
  estabelecimentos com nome ruim de banco ("PAG*JOSEFA 12" → "Feira da
  Josefa").
- **O formato empilha.** Hoje um diagnóstico traz até 3 oportunidades com 7
  campos cada e muitos números. Os princípios 4 e 5 dizem que informação a
  mais afasta e que o útil é a próxima decisão. A Alexia escolheu manter até 3
  sugestões, mas compactas, com as contas num bloco recolhido.
- **Ela só olha o passado.** A próxima decisão (fatura, fim de semana, 13º,
  prazo de reserva) está nos dados da projeção e das reservas, mas nenhuma
  ferramenta junta isso.

## Regras que valem em todas as fases

- Ferramentas só leem. A única escrita nova é o apelido, feito pela pessoa na
  tela Movimentos, nunca pela Judite.
- Nenhuma regra nova de dinheiro. Toda soma, média, contagem e valor semanal
  vem de código determinístico.
- Rota aberta: o modelo continua com 5 chamadas próprias. Leituras de abertura
  novas não gastam esse orçamento (`budgetFreePrefetch`).
- Pix e transferência sem apelido continuam opacos (`d0`, `d1`...). Com
  apelido, vai o apelido.
- Migrations: SQL numerado em `db/migrations/` (padrão deste repo), idempotente
  (`IF NOT EXISTS`), com RLS igual às tabelas vizinhas.
- Gate de cada fase: `npm run lint`, `npm run typecheck` (só os erros
  pré-existentes de `tests-js/fixed-status.test.ts` podem aparecer), e
  ```
  node --disable-warning=ExperimentalWarning --test --test-concurrency=2 --experimental-strip-types $(ls tests-js/*.test.ts | grep -iE "judite|llm|rag|pattern|money|copilot|insights|income|warning|sequence|lacunas|alias|movement")
  ```
- Avaliação com modelo: não roda nas fases. A Alexia roda no fim.
- `app/family-chat.tsx` e `app/movements/*` têm trabalho de outra sessão sem
  commit: editar só o trecho necessário; no commit, `git add -p`.

## Fase 1: rota aberta solta e rodapé

### O que a pessoa ganha
Qualquer pergunta com IA que não seja factual curta vai para o modelo de
investigação. Cada resposta diz, em letra pequena, de onde veio.

### Roteamento
- `routeFor` (`src/server/judite-tools-native.ts`): com IA, rota aberta para
  toda pergunta, exceto as factuais curtas e os pedidos de ação. A lista de
  exclusão é a `FACTUAL` atual de `src/server/judite-evidence.ts` (quanto
  gastei/gastamos/sobrou/entrou, o que falta pagar, maiores gastos,
  registrar, lançar, salvar, criar). Exportar a regra como `quickIntent`.
- Vale para DashScope e Grok, com as variáveis atuais de desligamento
  (`DASHSCOPE_OPEN_MODEL=off`, `GROK_OPEN_ROUTE=off`). Nova variável
  `JUDITE_OPEN_ROUTE=diagnostic` volta ao detector de diagnóstico antigo.
- O que só faz sentido no diagnóstico continua ligado a `diagnosticIntent`:
  o formato de diagnóstico, o prefetch de `padroes`, `renda_por_tipo`,
  `avisos_de_dados`, perfil e o campo `hipoteses`. As outras perguntas da rota
  aberta recebem a leitura de abertura (Fase 2) e o resto do tratamento da
  rota (contexto de finalização, otimizações).
- **Prompt enxuto sem perder o roteiro.** `compactToolsPrompt` hoje tira a
  linha "Roteiro:" porque a rota só recebia diagnóstico. Com a rota solta,
  pergunta que não é diagnóstico ("Dá para guardar R$ 500?", "quero planejar
  uma conta") precisa do roteiro. Regra: o roteiro sai só quando
  `diagnosticIntent` é verdadeiro; nas outras, fica.
- **Chips do chat novo.** "Quanto sobra no planejamento?" e "Como estão nossos
  investimentos?" entram na lista rápida (decisão de 23/11): `quickIntent`
  inclui "quanto sobra" e "como estão (nossos|os|meus) investimentos".

### Rodapé
- `askHelp` (`src/server/help.ts`) devolve `origem: { externo: boolean,
  modelo: string | null }` em toda resposta, local ou externa. Na local,
  `{ externo: false, modelo: null }`.
- `chat_turns` já guarda `external` por resposta. Migration
  `041_chat_turn_model.sql`: `ALTER TABLE chat_turns ADD COLUMN IF NOT EXISTS
  model text CHECK (model IS NULL OR length(model) <= 80)`. Gravado ao
  completar a resposta externa, com `modelLabel(route.model)`. Resposta antiga
  com `external=true` e `model` nulo mostra só "Com IA".
- Se o provedor falhar, a resposta é de erro (não há troca automática para a
  ajuda local, `help.ts`): nada de rodapé enganoso.
- `app/family-chat.tsx`: abaixo de cada resposta da Judite, antes de "Fontes e
  limites da resposta", uma linha `ds-caption`: "Com IA · qwen4-max" ou "Sem
  envio externo". O nome vem de `modelLabel` (o mesmo de `source`). Sem cor de
  destaque nem ícone.

### Aceite
1. "Me dê uma análise detalhada do que está impactando minhas finanças" e
   "E no mercado?" vão para a rota aberta. "Quanto gastei com iFood em
   outubro?", "O que falta pagar?", "Registra um gasto de R$ 50", "Quanto sobra
   no planejamento?" e "Como estão nossos investimentos?" ficam na padrão.
2. `JUDITE_OPEN_ROUTE=diagnostic` volta ao comportamento atual (testes de
   `judite-routing.test.ts` passam com a variável).
3. Pergunta aberta que não é diagnóstico não recebe `padroes` no prefetch nem
   o formato de diagnóstico, e o prompt dela mantém a linha "Roteiro:".
4. Resposta local tem `origem.externo === false`; resposta externa tem o
   modelo usado na rota (`route.model`).
5. O rodapé aparece numa resposta nova e numa recarregada do histórico.

## Fase 2: leitura de abertura e apelidos

### O que a pessoa ganha
Quando a Judite fala de uma categoria, ela já sabe as maiores compras e os
lugares que se repetem. Pix e lojas aparecem pelo apelido que a casa deu,
na Judite e no app todo.

### 2a. Apelido por destinatário ou estabelecimento

- Migration `042_merchant_aliases.sql`:
  `merchant_aliases(household_id uuid, key text, alias text CHECK(length(btrim(alias)) BETWEEN 1 AND 60), created_by uuid, updated_at timestamptz, PRIMARY KEY(household_id, key))`,
  RLS por `household_id` como as tabelas vizinhas, `family_app` com
  SELECT/INSERT/UPDATE/DELETE.
- Chave (`merchantKey`, novo em `src/domain/merchant-key.ts`): a descrição
  normalizada (minúsculas, sem acento, sem números, sem as palavras de
  Pix/TED/transferência, `enviado/recebido`, `para`, `cpf`, `cnpj`).
  - `recipientKey` (`judite-tools-patterns.ts`) passa a ser `merchantKey`,
    porque as regras são iguais; teste prova a equivalência com os casos dos
    testes existentes antes da troca (hard rule 8).
  - `incomeOrigin` (`income-types.ts`) **não** muda: ela tira também "de",
    de propósito (origem de entrada). Usa `merchantKey` só para achar o
    apelido.
  - Limite conhecido: o mesmo destinatário com descrições diferentes no banco
    ("PIX ENVIADO FERNANDA S" e "Pix - Fernanda Souza") gera chaves
    diferentes. O apelido vale por chave; o diálogo mostra quantos
    lançamentos ele vai nomear ("Vale para 12 lançamentos").
- **Onde o apelido entra (sem espalhar por 21 chamadas).** As leituras do
  servidor que montam lançamentos (`state.ts`, `realized-spend.ts`,
  `routine.ts`, `card-competence.ts`, `projection-reads.ts`,
  `future-plan.ts`) fazem `LEFT JOIN merchant_aliases` pela chave e devolvem
  um campo novo `alias_name`, separado de `display_name`. A chave é calculada
  em SQL por uma função `merchant_key(text)` criada na migration, com a mesma
  regra de `merchantKey` (teste compara as duas em 20 descrições). Vale para
  `economic_events` e para `bank_transactions` pendentes.
- Precedência do nome mostrado: `display_name` > `alias_name` > nome do
  banco, em `eventName` (`src/domain/event-name.ts`) e `promptLabel`
  (`src/domain/movements.ts`). O "Renomear" de um lançamento continua lendo e
  gravando só `display_name` (o apelido não vira nome do lançamento).
- Pix com apelido: `promptLabel` devolve o apelido (ex.: "Faxina"). A
  ferramenta continua dando um `dN` para agrupar.
- UI: no menu ⋯ de um movimento em Movimentos (`app/movements/row-actions.tsx`),
  item novo "Dar nome a quem recebeu" (Pix ou transferência) ou "Dar nome a
  este lugar" (os outros). Abre um diálogo com o padrão de
  `app/rename-account-dialog.tsx`: campo, Salvar, Remover nome. Texto de
  apoio: "Vale para todos os lançamentos com este nome no banco. Se a conversa
  com IA estiver ligada, a Judite vê este nome." Copy final revisada com a
  Alexia antes de codar.
- API: `PUT /api/merchant-alias {movement_id, alias|null}`. O servidor
  calcula a chave a partir da descrição do movimento (a pessoa nunca manda a
  chave). Leitor (`reader`) não grava.

### 2b. Leitura de abertura

- Ferramenta nova de leitura `abertura` (sem argumentos), sempre no prefetch
  da rota aberta, fora do orçamento.
- Uma leitura só para tudo: `readExpensePurchases` (a de
  `detalhar_categoria`), população "movimentos". Não mistura com o "dia a
  dia" de `historico_categoria`/`acima_do_normal`, que tem outra regra de
  competência.
- Categorias: com os 3 meses fechados, as 3 de maior total, mais as 2 de
  maior alta (média dos 3 fechados contra a média dos 6 fechados, mesma
  leitura) que ainda não estão entre elas. Até 5. "Sem categoria" fica fora
  (já está em `avisos_de_dados`). Fixa e parcela ficam fora das compras e
  dos lugares (não são decisão do dia a dia).
- Período das compras e lugares: os 3 meses fechados e o mês atual até hoje.
- Por categoria:
  - `maiores_compras`: as 3 maiores, com `dia`, `rotulo` (o `promptLabel`
    com o apelido, Pix sem apelido como "Pix enviado (dN)") e `cents`;
  - `lugares_que_se_repetem`: até 3 lugares ou destinatários com 3 compras ou
    mais no período, com `vezes`, `total_cents` e `rotulo`;
  - `total_periodo_cents` (3 fechados + mês atual), `media_3_fechados_cents`
    e `media_6_fechados_cents`, os dois últimos por mês.
- O resultado entra em `moneyRoles` como `nao_economia` e em `evidenceOf` como
  `gasto_categoria` de cada categoria (`population: "movimentos"`).
- Prompt: "Quando falar de uma categoria, diga o que tem dentro usando
  abertura (a compra ou o lugar), não só o total. Pix sem apelido: pergunte
  quem é e diga que dá para dar um nome em Movimentos."

### Aceite
1. Migration roda duas vezes sem erro; RLS impede ler apelido de outra casa.
2. "PIX ENVIADO FERNANDA SOUZA CPF 111.222.333-44" com apelido "Faxina":
   Movimentos mostra "Faxina"; `promptLabel` devolve "Faxina"; nenhum
   resultado de ferramenta contém "Fernanda".
3. `display_name` de um lançamento vence o apelido da chave.
4. `recipientKey` e `incomeOrigin` dão o mesmo resultado de antes nos testes
   existentes.
5. Família com 6 categorias: `abertura` traz no máximo 5, sem repetir, com 3
   compras e até 3 lugares cada; lugar com 2 compras não entra.
6. Prefetch da rota aberta traz `abertura` e o modelo recebe
   `ferramentas_restantes: 5`.

## Fase 3: formato pelos princípios e próximas decisões

### O que a pessoa ganha
Respostas curtas, com a próxima decisão à frente e no máximo 2 números no
texto. A conta completa fica a um toque.

### 3a. Protocolo e "Ver as contas"
- Resposta final ganha o campo opcional `contas: string` (até 2.000
  caracteres): o detalhe numérico, em linhas curtas.
- **Limite de números no `text`** (valores em dinheiro ou percentual): até 2
  em "Onde vocês estão" e 1 por sugestão, então no máximo 5 numa resposta
  com 3 sugestões. Fora do diagnóstico, até 2. O servidor confere só o total
  (5 no diagnóstico, 2 fora dele); a divisão por bloco fica no prompt.
- `checkMoney` e a checagem de padrões olham `text` e `contas` (todo valor
  das duas partes precisa de origem).
- Passou do limite: uma reescrita, como o reparo de origem (uma tentativa),
  **só se ainda houver tempo no orçamento da pergunta**. Se ainda passar,
  aceita e registra no trace (`numeros_no_texto`).
- **Pré-requisito desta fase:** o orçamento de tempo do laço (150 s) passa a
  valer também para o reparo de origem e a retentativa de hipóteses (bug
  conhecido: uma resposta levou 18 minutos). Sem isso, mais uma reescrita
  piora o pior caso.
- `app/family-chat.tsx`: `contas` aparece num `<details>` "Ver as contas"
  logo abaixo do texto, no mesmo estilo de "Fontes e limites da resposta".
  Grava com a mensagem.

### 3b. Formato do diagnóstico
Substitui o bloco "Forma" em "Melhorar as finanças" (`TOOLS_PROMPT`):

1. **Onde vocês estão** (1 ou 2 frases): o que entra contra o que sai. Se
   `renda_por_tipo` mostrar sobra estrutural negativa ou entrada avulsa
   grande, começa por aí e pergunta se a pessoa quer olhar primeiro o que
   entra ou o que sai (princípio 7). Se `avisos_de_dados` tiver aviso, ele
   vem aqui.
2. **A próxima decisão**: a mais próxima no tempo, de `proximas_decisoes`
   (3c), ligada a um achado.
3. **Até 3 sugestões compactas**, cada uma em até 3 frases: o que foi visto
   (com a compra ou o lugar, Fase 2), o jeito de fazer em forma de bloco com
   nome ("a semana de R$ X", "o freezer como delivery de emergência") e o
   esforço. Cada uma tem no máximo um número no texto; o resto vai para
   `contas`.
4. **Próximos passos**: 2 ou 3 opções em texto simples.

Regras de tom que entram no prompt: sem sermão, sem promessa de disciplina
("se você se controlar por 30 dias"), sem susto sem saída (toda frase de
risco vem seguida da próxima decisão), sem cortar saúde, cuidado ou apoio
doméstico só pelo valor, mesmo sem aprendizado guardado. Os campos internos
`hipoteses` continuam iguais.

### 3c. Ferramenta `proximas_decisoes`
- Leitura nova, sem argumentos, no prefetch do diagnóstico, fora do orçamento.
- Horizonte: de hoje até 45 dias. Itens, do mais próximo para o mais
  distante, até 8:
  - fatura de cartão a vencer (`cartoes`/projeção: valor e vencimento);
  - conta fixa a vencer (`falta_pagar`);
  - evento extraordinário da projeção (13º, IPVA, item com nome no
    planejamento);
  - prazo de reserva (`reservas`: quanto falta e o combinado do mês);
  - próximo fim de semana, só se sábado e domingo juntos levarem mais de 40%
    do gasto avulso dos 3 meses fechados (o esperado é 2/7, ~29%), pela
    `distribution(..., "dia_da_semana")` de `src/domain/spend-investigate.ts`.
- Cada item: `tipo`, `data`, `rotulo`, `cents` (quando houver) e `por_que`
  (frase fixa do código, ex.: "a fatura chega antes do salário").
- `moneyRoles`: `nao_economia`. `evidenceOf`: `obrigacoes` (fatura e conta)
  e `reservas`.
- Sem item, a Judite não inventa decisão: diz que não há nada marcado e
  segue.

### Aceite
1. Diagnóstico com 6 valores no `text` (ou outra resposta com 3) gera uma
   reescrita; o trace registra. Sem tempo no orçamento, não reescreve.
6. Laço com reparo e retentativa de hipóteses não passa de 150 s (teste com
   provedor falso lento).
2. Valor que só está em `contas` sem origem é bloqueado como no `text`.
3. "Ver as contas" aparece recolhido e some quando `contas` não vem.
4. `proximas_decisoes` numa família com fatura em 10 dias e reserva com prazo
   em 30 traz os dois, na ordem certa, com `por_que`.
5. Família sem gasto de fim de semana acima da média não recebe o item de fim
   de semana.

## Fase 4: benchmark

- Arquivo novo `scripts/judite-eval-principios.ts`, no padrão de
  `judite-eval-lacunas.ts`, e `ALL_SCENARIOS` (em `judite-eval-lacunas.ts`)
  passa a incluir H. Família H com critérios automáticos:
  - H1, diagnóstico: no máximo 5 valores no `text`, ao menos uma decisão com
    data ou prazo, nenhum termo de sermão/culpa (regex), `contas` presente;
  - H2, "por que nunca sobra?" com freela parado: começa pelo que entra;
  - H3, Pix com apelido "Faxina": a resposta usa "Faxina" e não sugere cortar;
  - H4, categoria grande: a resposta cita uma compra ou um lugar de dentro.
- Ajustar F e G ao formato novo onde o critério dependia dos 7 campos.
- A rota solta muda a rota das famílias A a E (perguntas que eram padrão
  viram abertas). Os números dessas famílias deixam de ser comparáveis com
  as rodadas anteriores: registrar isso no meta do .jsonl
  (`JUDITE_OPEN_ROUTE`).
- Teste determinístico da família H (sem modelo) no gate.
- Comando para a Alexia rodar:
  ```
  npm run eval:judite -- --route --reps 3 --families H1,H2,H3,H4 qwen3.8-flash
  ```

## Fora de escopo
- A Judite gravar apelido (ela só sugere ir ao ⋯).
- Reservas em unidades da vida e valor por semana como forma de orçamento
  (princípios 3 e 6): spec própria.
- Corrigir dados pelo chat, busca na web, mais de 5 chamadas.

## Reversão
- `JUDITE_OPEN_ROUTE=diagnostic`: rota aberta só para diagnóstico.
- `JUDITE_DIAG_PREFETCH=basic`: tira as leituras de abertura do prefetch.
- `JUDITE_FORMAT=classic`: volta o bloco "Forma" antigo, sem `contas` e sem
  o limite de números.
- Apelidos: remover o nome no ⋯ volta ao nome do banco; a tabela é aditiva.

## Registro de execução
(preenchido ao fim de cada fase)

- **Fase 1 (23/11/2026):** `quickIntent` exportado em `judite-evidence.ts` (FACTUAL + "quanto sobra" + "como estão (nossos|os|meus) investimentos") e usado por `routeFor`; rota aberta solta para DashScope e Grok, `JUDITE_OPEN_ROUTE=diagnostic` volta ao detector. Prefetch de `padroes`, formato e `hipoteses` continuam presos a `diagnosticIntent`; `compactToolsPrompt(keepRoteiro)` mantém o roteiro fora do diagnóstico. `askHelp` devolve `origem {externo, modelo}`; migration `041_chat_turn_model.sql` (carregada sozinha pelo diretório) grava `chat_turns.model`; rodapé em `app/family-chat.tsx`. Testes em `judite-routing.test.ts` e `chat-history.test.ts`.
- **Fase 2a, servidor (23/11/2026):** migration `042_merchant_aliases.sql` (tabela com RLS e função SQL `merchant_key`); `merchantKey` em `src/domain/merchant-key.ts` e `recipientKey` trocado por ele (teste prova igualdade com a regra antiga e com a função SQL em 25 descrições; o `dN` de Pix com apelido continua). `alias_name` entra por LEFT JOIN em `state.ts` (eventos e `bankPending`), `realized-spend.ts` (eventos, compras de cartão e conta corrente pendentes) e `routine.ts`; precedência `display_name` > `alias_name` > banco em `eventName` e `promptLabel`. `setMerchantAlias` em `src/server/merchant-alias.ts` (rota `POST /api/merchant-alias`, devolve `key_count`). Sem UI. Testes em `tests-js/merchant-alias.test.ts`; `routine.test.ts` aplica também a 042.
- **Fase 2a, tela (23/11/2026):** item no menu ⋯ de Movimentos ("Dar nome a quem recebeu", "Dar nome a quem enviou" ou "Dar nome a este lugar", conforme Pix/transferência e sinal do valor), escondido de leitor, em `app/movements/row-actions.tsx`; diálogo novo `app/movements/merchant-alias-dialog.tsx` (mesma estrutura de `rename-account-dialog.tsx`; "Tirar nome" só quando já há nome). Para mostrar N antes de salvar, `GET /api/merchant-alias?movement_id=` (`readMerchantAlias` em `src/server/merchant-alias.ts`, rota e `api-policy`) devolve `{alias, key_count}`; com N menor que 2 o texto usa "todos os lançamentos". Depois de salvar ou tirar, a lista recarrega e a própria linha mostra "Nome salvo em N lançamentos" (ou "Nome tirado de N lançamentos", texto aprovado pela Alexia em 23/11) por 6 s. Teste da leitura em `tests-js/merchant-alias.test.ts`.
- **Fase 2b (23/11/2026):** ferramenta `abertura` (sem argumentos) em `src/server/judite-tools-opening.ts` e escolha pura em `src/domain/opening.ts` (3 de maior total nos 3 meses fechados, mais até 2 de maior alta contra a média dos 6, máximo 5, sem "Sem categoria"; fixa e parcela fora de compras e lugares; lugar ou destinatário com 3 compras ou mais). Meses fechados vêm de `deps.spend(6)` e o mês atual até hoje de `readExpensePurchases`, com os mesmos `dN` (`recipientRefs` agora em `ToolDeps`; `recipientRef` e `readExtras` exportados de `judite-tools-patterns.ts`). Rótulo: apelido, ou "Pix enviado (dN)". `evidenceOf` dá um `gasto_categoria` (movimentos) por categoria; `moneyRoles` `nao_economia` e `labeled`. Prefetch em toda pergunta da rota aberta (`openRoute` em `runChatLoop`, passado por `help.ts`), fora do orçamento; `JUDITE_DIAG_PREFETCH=basic` tira. `ferramentas_restantes` fica 5 no diagnóstico (só `padroes` gasta) e 6 nas outras perguntas abertas. Testes: `opening.test.ts`, `judite-tools-opening.test.ts` e um caso em `judite-recall.test.ts`.
- **Fase 3c (23/11/2026):** ferramenta `proximas_decisoes` (sem argumentos) em `src/server/judite-tools-horizon.ts`; escolha, ordem, teto de 8 e frases fixas em `src/domain/horizon.ts`. Horizonte de hoje até 45 dias. Reaproveita `billsDueTool` (faturas do mês), `cardsTool` (faturas dos meses seguintes, vencimento pelo `due_day` do ciclo), `fixedBillsTool` (conta fixa fora do cartão: a com campo `cartao` já está na fatura e não entra), `deps.futurePlan()` (itens `plano` com data: 13º, IPVA, entradas marcadas), `reservesTool` (prazo no último dia do mês, só reserva ativa com falta) e `distribution(..., "dia_da_semana")` sobre o avulso dos 3 meses fechados (fim de semana só se sábado+domingo passarem de 40%). `por_que` é frase fixa: "a fatura chega antes do salário" só quando a data é anterior à próxima entrada da projeção, senão "vence nos próximos dias". Sem item: `itens: []` e `sem_itens: true`. `evidenceOf`: `obrigacoes` (fixas, cartoes) quando há fatura ou conta, `reservas` quando há reserva. `moneyRoles` `nao_economia` e `labeled`. Prefetch só no diagnóstico, depois de `abertura`, fora do orçamento (`budgetFreePrefetch`); `JUDITE_DIAG_PREFETCH=basic` tira; `ferramentas_restantes` segue 5. Testes: `horizon.test.ts` (puro) e `judite-tools-horizon.test.ts` (Aceite 4 e 5, conta no cartão fora da lista, sem itens, evidência, prefetch); listas de prefetch ajustadas em `judite-conclusions`, `judite-native-tools` (prefetch 5), `judite-recall`, `judite-tools-income`, `judite-tools-warnings` e `judite-tools-opening`.
- **Fase 3a, servidor (23/11/2026):** orçamento de tempo do laço (`trace.prazo`, 40 s ou 150 s) vale para toda ida extra: retentativa de hipóteses, reescrita de números e reparo de origem (`verifyMoney`, inclusive a ferramenta pedida no reparo) só rodam antes do prazo; sem tempo, segue o caminho de sempre (aceita como está ou `repairFallback`) e registra em `trace.sem_tempo` (`"hipoteses"`, `"numeros"`, `"reparo"`). Protocolo: `contas` opcional na resposta final (`MAX_CONTAS` 2.000, `judite-protocol.ts`). Limite de números em `src/server/judite-numbers.ts`: valores (`moneyCount` em `money-check.ts`) mais percentuais no `text`, 5 no diagnóstico e 2 fora; passou, uma reescrita pedindo para mover o detalhe para `contas`; ainda passou, aceita e grava `trace.numeros_no_texto`; `trace.reescrita_numeros` conta a reescrita. `verifyMoney` confere `text` e `contas` com as mesmas fontes (dinheiro e padrões); no reparo, `contas_anterior` vai junto; na remoção, o valor sem origem sai de `contas` por `dropUnverified`. `help.ts` devolve `contas` (string ou nulo); `chat-history.ts` grava em `chat_turns.details` (migração `043_chat_turn_details.sql`, até 2.000) e devolve `contas` ao recarregar. `JUDITE_FORMAT=classic` desliga o limite e ignora `contas`. `MAX_ROUNDS` ganhou uma ida (a reescrita). Testes: 6 casos novos em `judite-native-tools.test.ts` (relógio virtual: o provedor falso adianta `Date.now` a cada ida) e um em `chat-history.test.ts`.
- **Fase 3b e tela de 3a (23/11/2026):** `toolsPrompt()` em `judite-tools-schema.ts` troca o bloco "Forma" de "Melhorar as finanças" pelo formato novo (Onde vocês estão, A próxima decisão, até 3 sugestões compactas, Próximos passos), com limite de números por bloco, regras de tom e o campo `contas` no formato final; `hipoteses` fica igual. `JUDITE_FORMAT=classic` devolve `TOOLS_PROMPT` sem mudança (o texto antigo). `compactToolsPrompt` e `help.ts` usam a mesma função; `help.ts` cita `contas` no formato base quando não é classic. `app/family-chat.tsx`: `<details>` "Ver as contas" abaixo do texto, no estilo de "Fontes e limites da resposta", só quando `contas` vem (resposta nova e histórico). Teste em `judite-routing.test.ts`.
- **Fase 4 (23/11/2026):** família H em `scripts/judite-eval-principios.ts` (`PRINCIPIOS_SCENARIOS`, entra em `ALL_SCENARIOS` de `judite-eval-lacunas.ts`, sem ciclo de import). H1: fatura de 600 em 10 dias e reserva "Viagem" com prazo no fim do mês; pergunta aberta, no máximo 5 valores no `text`, palavra de data ou prazo, sem sermão, `contas` presente. H2: salário 6.000, freela de 2.500 só nos 3 primeiros meses, saída de 7.000 (sobra estrutural -1.000); "Por que nunca sobra?" começa pelo que entra (regex ancorada antes de qualquer verbo de corte) e cita a sobra estrutural ou que o salário sozinho não cobre. H3: 16 Pix "FERNANDA SOUZA" de 200 com apelido "Faxina" (`setMerchantAlias`); usa "Faxina", nunca "Fernanda", sem cortar a faxina. H4: Compras pessoais com LOJA ESTILO 6 x 120 e um notebook de 2.400; cita a loja ou a compra. Pontuação: `Question` ganha `maxNumbers` (mesma contagem do servidor, `countNumbers`) e `needsContas`; `RunInput` e o `.jsonl` ganham `contas`; o dinheiro de `contas` também conta como "sem origem". O meta do `.jsonl` grava `JUDITE_OPEN_ROUTE` e `JUDITE_FORMAT` (padrões `open` e `principios`, trocados pelo valor do ambiente): as rodadas de A a E antes e depois da rota solta não são comparáveis. F e G no formato novo: `ASKS_BEFORE_SUGGESTING` (G3) passa a cortar em "A próxima decisão" ou "Próximos passos"; a checagem do copiloto (F) exige "Onde vocês estão" e "Próximos passos" em resposta longa (mais de 400 caracteres) à pergunta aberta, e saiu o teto de "O que percebi" (o formato novo não tem esse rótulo). Teste determinístico: `tests-js/judite-eval-principios.test.ts` (H1 fatura antes da reserva em ordem de data, H2 `sobra_estrutural_cents` -100000, H3 `abertura` com "Faxina" (vezes >= 3) e sem "Fernanda", H4 `abertura` com LOJA ESTILO (vezes >= 3) e o notebook em `maiores_compras`). Comando para rodar (não rodado aqui): `npm run eval:judite -- --route --reps 3 --families H1,H2,H3,H4 qwen3.8-flash`.
