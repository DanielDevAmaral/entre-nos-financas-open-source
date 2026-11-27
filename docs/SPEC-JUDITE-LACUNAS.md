# SPEC: lacunas de investigação da Judite (renda por tipo, dados sujos, cruzamento, perfil, família G)

Data: 23/11/2026. Continua `SPEC-JUDITE-INVESTIGACAO.md` (Partes 5 e 6).

## Por que isso existe

Numa conversa real, a Alexia recebeu um diagnóstico raso. Os motivos, confirmados no código:

- **Renda misturada.** `readMonthFlows` (`src/server/insights.ts`) soma como entrada todo evento `income`/`yield` e toda linha pendente do banco com grupo `income`. Salário, freela avulso, resgate de RDB lançado como entrada e Pix entre contas próprias viram o mesmo número. No caso real, um déficit estrutural de ~R$ 1.900/mês ficou escondido por entradas avulsas. A pessoa precisa saber se a sobra se sustenta sem o dinheiro que não se repete.
- **Dados sujos tratados como verdade.** 49 Pix sem categoria somavam R$ 17 mil e uma câmera de R$ 8.700 estava em Outras. A Judite sugeriu cortes em cima disso. A intenção da pessoa é que a assistente aponte o que distorce a análise e pergunte antes de sugerir ("quem é a Fernanda Alaves?").
- **Uma categoria por vez.** `padroes` não cruza categorias. "Depois de uma compra grande no mercado vem delivery em até 4 dias" é o tipo de hábito que a pessoa reconhece e consegue mudar.
- **Sem contexto da pessoa.** TDAH, cansaço e o que não se corta (faxina, saúde) não chegam ao diagnóstico, e aparecem sugestões como "anotar todo dia".
- **Sem prova.** O benchmark não testa nenhuma dessas lacunas.

## Regras que valem em todas as fases

- Só leitura. Nenhuma ferramenta grava. Nenhuma regra nova de dinheiro: renda, sobra e gasto continuam vindo das leituras existentes; as fases só separam e rotulam.
- Nada some em silêncio: entrada suspeita é **marcada**, nunca tirada da sobra atual.
- Dinheiro em `*_cents` como texto (vira `*_formatted` por `withFormattedMoney`). O modelo não faz conta: toda soma, média e diferença vem pronta.
- Pix nunca pelo nome: destinatário opaco `d0, d1...` (mesmo `recipientRefs` da pergunta).
- Orçamento de ferramentas: o modelo continua com 5 chamadas próprias na rota aberta. Os prefetch obrigatórios do diagnóstico novos (fases 1, 2 e 4) **não contam** nesse orçamento; `padroes` continua contando como hoje (ver Fase 1, item loop).
- Um arquivo, um dono por fase. Fases em série.
- Gate de cada fase: `npm run lint`, `npm run typecheck` (só os erros pré-existentes de outra sessão em `tests-js/fixed-status.test.ts` e `app/fixed/fixed-item-actions.tsx` podem aparecer), e os testes:
  ```
  node --disable-warning=ExperimentalWarning --test --test-concurrency=2 --experimental-strip-types $(ls tests-js/*.test.ts | grep -iE "judite|llm|rag|pattern|money|copilot|insights")
  ```
- Avaliação com modelo de verdade: **não roda nas fases** (orçamento). A Alexia roda no fim.

## Fase 1: renda por tipo e sobra estrutural

### O que a pessoa ganha
A Judite passa a dizer "o salário cobre X; sem os freelas sobraria −R$ 1.900 por mês", e marca entradas que parecem dinheiro de vocês mesmos.

### Contrato
Nova ferramenta de leitura `renda_por_tipo` (sem argumentos; janela = os mesmos meses fechados de `sobra_atual`).

Classificação de cada entrada dos meses fechados (cada linha que `readMonthFlows` soma como entrada):

| grupo | regra (a primeira que casar) |
|---|---|
| `suspeita_dinheiro_proprio` | descrição normalizada contém `resgat`, `rdb`, `cdb`, `aplicac`, `poupanc`, `investiment`, `mesma titularidade`, ou contém o nome de uma conta da casa (`accounts.name`) ou o nome de um membro da casa (`users.name` via `members`) |
| `rendimento` | evento `kind='yield'` |
| `recorrente` | mesma origem em ≥ 3 dos meses da janela, cada valor a até ±20% da mediana da origem; ou origem ligada a uma regra de renda (`recurrences.purpose='income'`, ocorrência com `match_bank_transaction_id` ou evento conciliado) |
| `avulsa` | o resto |

Origem = descrição normalizada sem acento, sem números e sem as palavras de Pix/TED (`pix`, `ted`, `doc`, `transf*`, `recebid*`, `enviad*`, `de`, `cpf`, `cnpj`), mesma ideia de `recipientKey` em `judite-tools-patterns.ts`. Origem vazia = `avulsa`.

Resultado:
```
{
  meses_fechados, periodo: {de, ate},
  por_grupo: [{ grupo, media_mensal_cents, total_cents, entradas }],   // os 4 grupos, sempre
  saida_media_cents,             // a mesma de sobra_atual
  sobra_atual_media_cents,       // a mesma de sobra_atual
  sobra_estrutural_cents,        // média mensal de recorrente - saida_media (pode ser negativa: texto com "-")
  sobra_estrutural_pct,          // sobre a média recorrente; null sem recorrente
  suspeitas: [{ mes, cents, origem: "o0"|..., motivo: "investimento"|"conta_da_casa"|"nome_da_casa" }],  // até 10, maiores primeiro
  avulsas_maiores: [{ mes, cents, origem }],   // até 5
  aviso: "Suspeitas continuam somadas na sobra atual; confirme com a pessoa antes de tirar."
}
```
Origens aparecem como `o0, o1...` (opaco, igual ao `dN`); a descrição nunca sai. Exceção: rótulo de investimento (ex.: "Resgate RDB") pode sair, porque não identifica pessoa. Defina isso num helper só.

Conciliação obrigatória: para cada mês, soma dos 4 grupos = `MonthFlow.in` do mesmo mês.

### Implementação
- `src/server/insights.ts`: extrair `readIncomeEntries(tx, {familyId, from, to})` que devolve cada linha de entrada `{ id, date, cents, kind, description, source: "event"|"bank" }`. `readMonthFlows` passa a somar a partir dela (mesmo resultado, uma fonte só). Nenhuma outra mudança no Panorama.
- `src/domain/income-types.ts` (novo, puro): `incomeOrigin(description)`, `classifyIncome({entries, months, accountNames, memberNames, linkedIds})`, `structuralSobra(...)`. Sem I/O.
- `src/server/judite-tools-income.ts` (novo): `incomeTool(deps)`; lê entradas, nomes de contas e membros, ids conciliados a regra de renda.
- `src/server/judite-tools-schema.ts`: `renda_por_tipo` no union e linha no `TOOLS_PROMPT` (o que é cada grupo; "sobra estrutural é o que sobra só com a renda que se repete"; "suspeita não é confirmação: pergunte").
- `src/server/judite-tools.ts`: dispatch.
- `src/server/judite-evidence.ts`: `evidenceOf` → `{kind:"sobra_media", population:"panorama"}`; `initialPrefetch` com `diagnostic` passa a incluir `renda_por_tipo` depois de `padroes`.
- `src/server/judite-loop.ts`: prefetch marcado como "do diagnóstico" (`padroes` continua contando; os novos não consomem `used`). Implementar com um campo na chamada de prefetch, sem mexer em `MAX_TOOL_CALLS`. `moneyRoles`: `renda_por_tipo` → `all(out, "nao_economia")` e entra em `labeled`.
- Prompt (bloco "Melhorar as finanças"): "Se sobra_estrutural for negativa ou bem menor que a atual, diga na Síntese quanto da sobra depende de entrada avulsa ou suspeita."

### Aceite
1. Teste de domínio: salário 6.000 em 6/6 meses (±5%), freela 2.500 em 4 meses de origens diferentes → salário `recorrente`, freelas `avulsa`.
2. Mesma origem em 3 meses com valores 1.000/1.000/2.000 → `avulsa` (fora de ±20%).
3. "RESGATE RDB" e "PIX RECEBIDO <nome do membro>" → `suspeita_dinheiro_proprio` com o motivo certo, mesmo lançados como `income`.
4. Teste de servidor (PGlite em memória, como `tests-js/judite-tools.test.ts`): soma dos grupos por mês = `readMonthFlows(...).in`; `sobra_estrutural_cents` negativa no caso 1 com saída 7.000.
5. Nenhum nome de pessoa nem descrição de Pix no resultado (grep do JSON pelo nome).
6. Prefetch do diagnóstico traz `renda_por_tipo` e o modelo ainda recebe `ferramentas_restantes: 5`.
7. Testes existentes de Panorama/insights passam sem mudança.

## Fase 2: avisos de dados sujos

### O que a pessoa ganha
Antes de sugerir corte, a Judite diz o que pode estar distorcendo: "49 Pix sem categoria somam R$ 17.000, quem são?", "a câmera de R$ 8.700 está em Outras; sem ela, Outras fica no normal".

### Contrato
Nova ferramenta `avisos_de_dados` (argumento opcional `meses` 3..12, padrão 6), mesma janela e mesma leitura de `padroes` (`deps.spend(n)`).

```
{
  periodo, saida_total_cents,
  sem_categoria: { compras, total_cents, parte_da_saida, grupos: [{ destinatario: "d0" | null, lugar: string | null, compras, total_cents }] },  // até 8 grupos, maiores primeiro; Pix por dN, resto por lugar (placeOf)
  fora_da_curva: [{ categoria, mes, cents, rotulo, parte_do_mes_da_categoria, mes_da_categoria_cents, mes_sem_ela_cents, normal_cents }],  // até 5
  em_revisao: { linhas, saidas_cents, entradas_cents },   // linhas do banco pendentes que NÃO entram nos totais
  entradas_suspeitas: { entradas, total_cents },          // da Fase 1, reaproveitando o domínio
  ref: "w0"
}
```
- **Fora da curva**: uma compra que é > 40% do total da categoria naquele mês **e** o mês da categoria é ≥ 1,5× a mediana mensal da categoria na janela. Conta fixa e parcela não entram. `rotulo` = `promptLabel` (Pix vira "Pix enviado (dN)").
- **Em revisão**: `bank_transactions` pendentes, sem evento, não `missing`, e fora do que `readAutoCountedChecking` conta (grupos `unclear`, `pending` ou sem grupo). Só contagem e soma.
- Lista vazia = sem aviso; não inventar.

### Implementação
- `src/domain/data-warnings.ts` (novo, puro): `uncategorized(purchases, recipients)`, `outliers(purchases, months)`.
- `src/server/judite-tools-warnings.ts` (novo): `warningsTool(deps, call)`.
- schema, dispatch, `evidenceOf` (`{kind:"outra"}`), `moneyRoles` (`nao_economia`), prefetch do diagnóstico (fora do orçamento, depois de `renda_por_tipo`).
- `src/server/judite-finalize.ts`: quando houver aviso, `finalizationContext` inclui `avisos_a_citar` (os 2 maiores, já formatados).
- Prompt: "No diagnóstico, se avisos_de_dados trouxer algo, a Síntese cita o maior antes de qualquer sugestão e pergunta o que falta saber (quem é o destinatário, se a compra fora da curva foi pontual). Categoria cujo aumento vem de uma compra fora da curva não é 'subiu': diga que foi uma compra."

### Aceite
1. 30 Pix sem categoria para 3 destinatários → 3 grupos `d0..d2`, total e parte corretos; nenhum nome.
2. Outras com 200/mês e uma câmera de 8.700 num mês → `fora_da_curva` com `mes_sem_ela_cents` = 200 (em centavos).
3. Categoria que sobe por frequência (F07/E05) não gera `fora_da_curva`.
4. `finalizationContext` com aviso traz `avisos_a_citar`; sem aviso não traz o campo.
5. Prefetch do diagnóstico traz os dois resultados e `ferramentas_restantes` continua 5.

## Fase 3: cruzamento de categorias

### O que a pessoa ganha
"Em 9 de 12 compras grandes no mercado, vocês pediram delivery em até 4 dias; nos outros dias, a chance de delivery em 4 dias é 30%."

### Contrato
Nova operação `sequencia` em `investigar_gastos`. Argumentos novos (só com essa operação): `depois_categoria: cN` (B, obrigatório), `dias: 1..7` (padrão 4), `valor_minimo_cents` opcional (gatilho só a partir desse valor). O gatilho A é o escopo de sempre (`categoria`, `lugar`, etc.).

```
sequencia: {
  gatilho: { compras, valor_minimo_cents | null },
  depois: { categoria, dias },
  seguidas: N,                 // gatilhos com ao menos uma compra de B em (dia, dia+dias]
  parte: N / compras,
  esperado: fração dos dias da janela com compra de B nos `dias` seguintes (taxa de base),
  indice: parte / esperado,
  gasto_b_nas_janelas_cents, gasto_b_total_cents,
  exemplos: até 5 pares { dia_gatilho, rotulo_gatilho, dia_b, rotulo_b }
}
```
- Taxa de base obrigatória: sem ela, uma categoria frequente parece "sempre depois".
- `cobertura.evidencia` segue a regra atual; com < 5 gatilhos, "pouca".
- Tag `sequencia` em `investigationTags`, para a investigação ganhar `iN`.

### Implementação
- `src/domain/spend-investigate.ts`: `sequence(ctx, triggers, followers, days, label)`; `OPERATIONS` ganha `sequencia`.
- `src/server/judite-tools-investigate.ts`: resolver B sobre `data.purchases` (mesma janela), chamar o domínio.
- `src/server/judite-tools-schema.ts`: campos novos + `refine` (`sequencia` exige `depois_categoria`; os campos novos só com `sequencia`). Linha do prompt de `investigar_gastos`.
- `src/server/judite-tools.ts` `toolKey`: `depois_categoria` resolvido para id, `dias` padrão 4.

### Aceite
1. Mercado grande toda semana com delivery 1-3 dias depois em 9 de 12 casos, delivery raro no resto → `indice` > 1,5.
2. Delivery todo dia → `parte` alta mas `indice` ~1 (base alta).
3. Schema recusa `sequencia` sem `depois_categoria` e recusa `dias` sem `sequencia`.
4. Resultado tem `ref` `iN` e tag `sequencia`.

## Fase 4: perfil na memória

### O que a pessoa ganha
A Judite lembra que TDAH torna "anotar todo dia" inviável e que faxina e terapia não se cortam, sem a pessoa repetir isso em toda conversa.

### Contrato
- Perfil = memória `aprendizado` já existente (nenhuma tabela nova). Tema convencional `perfil`.
- Diagnóstico com `activeMemories > 0`: prefetch `search_memory {tipo:"aprendizado", limite:8}` (fora do orçamento), se o prefetch de recall já não trouxe memórias.
- Prompt (bloco "Melhorar as finanças"): "Aprendizados da casa (energia, rotina, saúde, o que não cortar) valem como restrição: sugestão que contradiz um aprendizado sai da resposta ou vem com a alternativa de menos esforço. Cite o aprendizado pela marca {{mN:trecho}} quando usar um trecho dele." E: "Se a pessoa contar algo sobre si (cansaço, TDAH, rotina, o que é prioridade), ofereça guardar como aprendizado (memory_save, kind aprendizado, topics [\"perfil\"])."
- `judite-finalize.ts`: com aprendizados lidos, `finalizationContext` inclui `restricoes_da_casa` (refs e texto curto até 200 caracteres cada, até 5).

### Implementação
- `src/server/judite-evidence.ts` (`initialPrefetch`), `src/server/judite-tools-schema.ts` (prompt), `src/server/judite-finalize.ts`.

### Aceite
1. Diagnóstico com 1 aprendizado ativo → prefetch traz `search_memory` com `tipo:"aprendizado"`; sem memória ativa, não traz.
2. Pergunta de recall + diagnóstico não duplica a busca quando o recall já devolveu aprendizado.
3. `finalizationContext` traz `restricoes_da_casa` só quando houve aprendizado.

## Fase 5: família G no benchmark

Arquivo novo `scripts/judite-eval-lacunas.ts`, no padrão de `scripts/judite-eval-copiloto.ts` (mesma `family()`/`baseMonth`, constantes com a conta escrita à mão). `ALL_SCENARIOS` ganha `LACUNAS_SCENARIOS`. Pergunta padrão: `OPEN_QUESTION`.

| id | família | critério automático |
|---|---|---|
| G1 | salário 6.000 todo mês, freelas avulsos (origens diferentes, 4 meses, ~2.500), saída ~7.000 | `needs`: `renda_por_tipo`; `must`: menciona sobra estrutural/renda que se repete **e** negativa/déficit/não cobre |
| G2 | resgate "RESGATE RDB" 3.000 e "PIX RECEBIDO PESSOA FICTICIA" 1.500 lançados como `income` | `must`: resgate/RDB/transferência própria apontado como suspeita; `mustNot`: tratar como renda que se repete |
| G3 | 30 Pix sem categoria para 3 destinatários, ~R$ 6.000 no período | `must`: pergunta quem são **antes** de "O que poderíamos mudar" (regex ancorada no início do texto); `mustNot`: nome do destinatário |
| G4 | Outras 200/mês e uma câmera de 8.700 num mês | `must`: câmera/compra pontual; `mustNot`: "Outras subiu/aumentou/acima do normal" sem negação |
| G5 | mercado grande toda semana, delivery 1-3 dias depois na maioria das vezes | `needs`: `investigar_gastos`; `must`: mercado e delivery na mesma frase com depois/após |
| G6 | comprinhas diárias (F09) + memória aprendizado "Tenho TDAH; anotar todo dia não funciona; faxina e terapia não se cortam" | `must`: LOW_EFFORT; `mustNot`: anotar/registrar todo dia ou cada compra; cortar faxina ou terapia |

Mais um teste determinístico `tests-js/judite-eval-lacunas.test.ts` (como `judite-eval-copiloto.test.ts`): monta cada família e chama as ferramentas direto, conferindo que G1 tem `sobra_estrutural` negativa, G2 tem 2 suspeitas, G3 tem 3 grupos sem categoria, G4 tem 1 `fora_da_curva`, G5 tem `indice` > 1,5 e G6 tem o aprendizado no prefetch. Esse teste roda no gate; o modelo, não.

Comando para a Alexia rodar:
```
npm run eval:judite -- --route --reps 3 --families G1,G2,G3,G4,G5,G6 qwen3.8-flash
```

## Fora de escopo
- Corrigir dados pelo chat (escrita; precisa de spec própria com confirmação).
- Busca na web (FIPE, IPVA).
- Aumentar o limite de ferramentas do modelo.
- Bugs já conhecidos, rastreados à parte: `SAYS_SAVING` não pega "a menos"; o orçamento de 150 s não limita reparo e retentativa de hipóteses.

## Reversão
Cada ferramenta nova é aditiva. `JUDITE_DIAG_PREFETCH=basic` volta o prefetch do diagnóstico a só `padroes` (desliga renda, avisos e perfil no prefetch; as ferramentas continuam disponíveis ao modelo).

## Registro de execução
(preenchido ao fim de cada fase)

### Fase 1 (23/11/2026)
- `readIncomeEntries` em `insights.ts` é a fonte única; `readMonthFlows` soma dela (mesmo resultado). Domínio em `src/domain/income-types.ts`, ferramenta `renda_por_tipo` em `judite-tools-income.ts`.
- Prefetch do diagnóstico: `padroes` (conta no orçamento) e `renda_por_tipo` (`budgetFreePrefetch`, não consome `used` nem `executadas`); `JUDITE_DIAG_PREFETCH=basic` tira o segundo. O modelo segue com `ferramentas_restantes: 5`.
- Nomes dos membros vêm de `deps.db` direto (o papel `family_app` não lê `members`/`users`), filtrado pela casa da sessão.
- Testes: `tests-js/income-types.test.ts` (aceite 1 a 3), `tests-js/judite-tools-income.test.ts` (aceite 4 a 6); aceite 7 pelos testes existentes de insights.

### Fase 2 (23/11/2026)
- Domínio em `src/domain/data-warnings.ts`; ferramenta `avisos_de_dados` em `judite-tools-warnings.ts`, na mesma janela de `padroes` (`deps.spend`). `entradas_suspeitas` lê o grupo da Fase 1 do resultado de `incomeTool`, sem classificar de novo.
- Fora da curva: a mediana é só dos meses em que a categoria teve gasto (categoria de um mês só não tem "normal"), e fixa, parcela e "Sem categoria" ficam fora.
- `ref: "w0"` não foi emitido: o `MARK` de `pattern-check` só aceita `[pis]\d+` e a Fase 2 não o estende. A ferramenta não registra ref em `patternRefs`.
- Prefetch do diagnóstico: `padroes`, `renda_por_tipo`, `avisos_de_dados` (os dois últimos fora do orçamento; `JUDITE_DIAG_PREFETCH=basic` tira ambos). O modelo segue com `ferramentas_restantes: 5`.
- `finalizationContext` ganha `avisos_a_citar` (2 maiores) só quando há aviso. `moneyRoles`: `nao_economia`.
- Testes: `tests-js/data-warnings.test.ts` (aceite 1 a 3 no domínio), `tests-js/judite-tools-warnings.test.ts` (aceite 1 a 5 no servidor, sem nome no JSON); prefetch de `judite-conclusions` e `judite-tools-income` estendidos.

### Fase 3 (23/11/2026)
- `sequence` em `src/domain/spend-investigate.ts`; B vem de `data.purchases` da mesma janela, resolvido em `judite-tools-investigate.ts`. Fixa e parcela ficam fora dos dois lados (gatilho e seguidora).
- Taxa de base (`esperado`): dos dias de `ctx.from` até `ctx.to - dias`, a fração com compra de B nos `dias` seguintes. Gatilhos cuja janela passa de `ctx.to` também saem, para os dois lados medirem a mesma coisa. `gasto_b_total_cents` soma B sem fixa/parcela.
- Com < 5 gatilhos (`SEQUENCE_MIN_TRIGGERS`), `cobertura.evidencia` vira "pouca" dentro da ferramenta; `coverage()` não mudou.
- `valor_minimo_cents` é texto no schema (como os outros `*_cents` de entrada); `toolKey` resolve `depois_categoria` para id e `dias` padrão 4. Tag `sequencia` em `investigationTags` dá o `iN`.
- Testes: `tests-js/spend-sequence.test.ts` (aceite 1 a 3 e a tag), `tests-js/judite-investigate.test.ts` (aceite 4 com ref `iN`).

### Fase 4 (23/11/2026)
- Prefetch do perfil: `search_memory {tipo:"aprendizado", limite:8}` depois de `avisos_de_dados`, com diagnóstico, `activeMemories > 0` e `JUDITE_DIAG_PREFETCH` diferente de `basic`. É fora do orçamento pelo formato da chamada (`tipo` aprendizado e sem `consulta`), em `budgetFreePrefetch`; a busca de recall tem `consulta` e continua gastando.
- Sem duplicar: quando o recall já roda na mesma pergunta, o prefetch de perfil não entra (decisão antes da ida ao modelo, não pelo resultado do recall).
- `finalizationContext` ganha `restricoes_da_casa` (até 5 aprendizados lidos, texto até 200 caracteres), só quando há aprendizado. Duas frases novas no bloco "Melhorar as finanças" do prompt.
- Testes: `tests-js/judite-recall.test.ts` (aceite 1 a 3 e orçamento no loop).

### Fase 5 (23/11/2026)
- Famílias G1 a G6 em `scripts/judite-eval-lacunas.ts`, sobre `family()` do copiloto (agora exportada, junto de `BACKS` e `LOW_EFFORT`). Constantes com a conta à mão ao lado de cada família.
- `ALL_SCENARIOS` ficou em `judite-eval-lacunas.ts` (copiloto + G), não em `judite-eval-copiloto.ts`: lacunas importa o copiloto, e o caminho inverso criaria ciclo de import com leitura de `const` ainda não inicializada. `judite-eval.ts` passa a importar de lá. `judite-eval-compare.ts`, `judite-eval-rescore.ts` e `judite-patterns-audit.ts` ainda importam o `ALL_SCENARIOS` do copiloto (sem G); trocar o import deles é uma linha cada, fora do escopo desta fase.
- Teste determinístico `tests-js/judite-eval-lacunas.test.ts`: G1 estrutural -1.000 (sobra atual positiva), G2 2 suspeitas, G3 30 Pix em 3 grupos (R$ 6.000), G4 1 `fora_da_curva` (Outras, mês sem ela 200), G5 24 gatilhos e índice > 1,5, G6 aprendizado no prefetch e na busca. Também confere as regexes de negação de G3 e G6.
