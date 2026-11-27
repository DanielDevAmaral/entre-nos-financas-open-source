# Spec: Judite investiga e simula (copiloto de decisões)

Evolução da Judite de "detector de padrões" para investigação dirigida
(`investigar_gastos`) e simulação de mudanças (`simular_mudanca`). O modelo
decide o que investigar; o domínio determina os fatos. Nenhuma ferramenta grava.

Estado (22/11/2026): M1 concluído, M2 e M3 implementados, M4 com cenários e
critérios; a rodada com modelo de verdade depende de quem roda ter a chave.

## Diagnóstico da arquitetura original

Fontes canônicas encontradas e reaproveitadas:

| O quê | Onde |
|---|---|
| Compras do período (a mesma leitura de `detalhar_categoria`) | `readExpensePurchases`, `src/server/judite-tools-movements.ts` |
| Hora, parcela, salário, essenciais | `readExtras` / `toPurchase`, `src/server/judite-tools-patterns.ts` |
| Contexto do período (metades, dias, hora real) | `buildContext`, `src/domain/spend-patterns-core.ts` |
| Projeção (fixas, faturas, parcelas, saldo dia a dia, menor saldo) | `projectFuture` / `applyScenario` / `compareFuture`, `src/domain/future-months.ts`; leitura em `readFuture`, `src/server/future-plan.ts` |
| Conta fixa de transação | `fixedEventIds`, `src/server/fixed-events.ts` |
| Laço de ferramentas, cache por pergunta, chave canônica | `src/server/judite-tools.ts`, `src/server/judite-loop.ts` |
| Proveniência do dinheiro e dos padrões na resposta | `checkMoney` (`money-check.ts`), `checkPatterns` (`pattern-check.ts`) |
| Avaliação com modelo (famílias fictícias, pontuação pura) | `scripts/judite-eval*.ts` |

A projeção **não modela o dia a dia** (`everyday.weekly = null`, decisão de
15/11/2026): gasto variável não está nela. Isso limita o que a simulação pode
dizer sobre caixa (ver M3).

## M1: auditoria de `padroes`

### O que já existia

O rastreio (`spend-patterns-trace.ts`, `judite-patterns-trace.ts`) já registrava
cada candidato com motivo exato de rejeição, verificações (valor e limite),
distribuições completas, séries mensais, ids das compras do recorte e do corte,
o caminho de seleção (enviado, deduplicado, corte do limite) e a sobreposição
entre aprovados (Jaccard e cobertura do menor). Só em desenvolvimento
(`JUDITE_PATTERNS_TRACE=1`), em `work/padroes-trace/`, arquivo 0600, apagado em 3
dias, sem descrição completa nem nome de pessoa. Um teste garante resultado
idêntico com e sem rastreio.

### O que este trabalho acrescentou

- `overlapRelation`: cada par sobreposto vira `duplicado` (Jaccard ≥ 0,8, mesma
  análise), `mesmas_compras` (Jaccard ≥ 0,8, análises diferentes, ou seja,
  complementares), `contido` (cobertura ≥ 0,8: um específico dentro de um
  agregado; `especifico` diz qual) ou `parcial`. O 0,8 está numa constante
  marcada como hipótese a testar. Só diagnóstico: a seleção não mudou.
- `scripts/judite-patterns-audit.ts` (`npm run audit:padroes [-- F01 F03]`): monta
  as famílias fictícias em memória, chama `padroes` com rastreio e escreve
  `work/padroes-audit-<execução>.md/.json`. Sem modelo, sem rede, sem dado real.
- Dez famílias fictícias, uma por cenário do M4 (`scripts/judite-eval-copiloto.ts`).

### Resultados (execução sobre E e F01–F10)

Perdas de informação:

1. **Pix para pessoa não existe como lugar.** `promptLabel` troca a descrição de
   Pix por "Pix enviado" e `placeOf` descarta esse rótulo. Em F03 (faxina, 4 Pix
   de R$ 180 por mês à mesma pessoa) `recorrencia_escondida` nem é avaliada; o
   serviço aparece como "concentração na segunda" e "9 de 14 picos na segunda".
   O insight certo (serviço regular, organizável ou negociável) se perde.
2. **Linha do banco em revisão fica fora.** `readExpensePurchases` descarta
   `review`; parcelas que ainda não viraram lançamento não entram em
   `comprometimento`. (Em F05, depois de virarem lançamento, entram: 21 parcelas.)
3. **Crescimento de comprometimento não é detectado.** F05: parte da renda em
   fixas e parcelas sobe de 27% para 37%, mas `comprometimento` só aprova nível
   ≥ 40%, e uma compra parcelada nova por mês fica abaixo do limite de 2. Nada
   olha as parcelas futuras.
4. **Fragmentação não tem detector.** F04 (delivery em 2 cartões e Pix) não gera
   nenhum achado sobre o espalhamento; só concentrações de calendário.
5. **Hipóteses que a evidência derruba não chegam ao modelo.** Em F02 o
   rastreio tem `gasto_por_mes_cents` 800 → 800 junto do "pix subiu", mas o
   destaque enviado só traz as partes (o modelo não vê que o total ficou igual).

Falsos positivos:

1. **Calendário de agenda fixa.** Compras em dias fixos (combustível nos dias 4,
   11, 18, 25; farmácia nos dias 9 e 23) passam como `concentracao_tempo` por
   lugar: 2 de 4 compras no "meio" dá índice 1,53 contra o limite 1,5. Aparecem
   em **todas** as famílias, inclusive F08 (nada relevante), que envia 5 destaques.
   A alavanca `corte_no_pico` vira "dinheiro em jogo" de uma compra agendada.
2. **Ritmo do salário.** `ritmo_salario` aprova "7 dias depois do salário" em
   F01 e em E (salário no dia 5, compras logo depois). O detector não olha se
   faltou dinheiro antes do salário seguinte.
3. **Troca de rótulo vira tendência.** F02: o dinheiro migra do cartão para o
   Pix no mesmo restaurante; sai "queda por frequência" no restaurante (melhora
   falsa) e "alta por frequência" no Pix (piora falsa), ambos com em_jogo R$ 400.
4. **Melhora falsa por parcelamento.** F05: a compra à vista cai porque as
   parcelas sobem; sai "queda por valor médio" na loja com em_jogo R$ 900 e o
   total no cartão não mudou.

Seleção e redundância:

- `em_jogo` mistura três grandezas: alavanca de economia (concentração,
  compras pequenas, recorrência), diferença entre metades (tendência, ritmo,
  picos) e dinheiro movimentado (lugares, comprometimento, forma de pagamento).
  Ordenar por ele põe "R$ 400 que mudaram de forma de pagamento" ao lado de "R$
  129 de assinatura cancelável".
- A deduplicação exata (mesma análise, corte e base) remove metade dos
  aprovados (E: 32 de 57; F01: 18 de 25), e o corte do limite tira mais 17 em E.
  Os pares `contido` são muitos (E: 184), quase sempre a casa ou a conta contendo
  o lugar; a regra de especificidade já fica com o lugar. Os específicos
  contidos que ficaram de fora nas famílias F são o mesmo achado em outro
  recorte (categoria e etiqueta de mesmo conteúdo), não um insight perdido.
- **O corte do limite tira os achados certos.** Em E, os 8 enviados são ritmo do
  salário e concentrações de calendário; ficam de fora (`ranking_cutoff`) a
  assinatura de R$ 21,90 (`recorrencia_escondida`, o que E06 espera), a alta do
  lazer (`tendencia`, o que E05 espera) e as compras pequenas da padaria. Só
  aparecem quando o modelo filtra por categoria.

O que funciona: recorrência por lugar (F06), compras pequenas (F09), tendência
de queda (F07, com dedup segurando a redundância a 2 achados) e o bloqueio de
hora em cartão sem hora (E).

Consequência para o M2: em vez de mexer nos detectores (o que mudaria respostas
de produção), a investigação dirigida traz o que a auditoria mostrou faltar:
destinatário de Pix sem nome, gasto total junto da forma de pagamento, ciclo do
salário com o saldo depois dele, fragmentação por meio de pagamento e parcelas
futuras. A seleção por relevância fica para depois de o M4 medir o efeito.

## M2: `investigar_gastos`

Arquivos: `src/domain/spend-investigate.ts` (puro), `src/server/judite-tools-investigate.ts`.

- **Leitura única.** `loadSpend` (em `judite-tools-patterns.ts`) lê a janela uma
  vez por pergunta e serve `padroes`, `investigar_gastos` e `simular_mudanca`
  (cache `spend` em `ToolCache`). `padroes` passou a usar o mesmo carregador sem
  mudar o resultado (testes de padrões verdes).
- **Escopo fechado.** Filtros: categoria (`cN`), conta (`aN`), etiqueta, lugar,
  destinatário (`dN`), forma de pagamento, destaque (`pN`), meses (3 a 12). Até 3
  operações por chamada sobre o mesmo filtro, uma ida ao modelo. Só a casa de
  quem pergunta (as mesmas leituras `asUser`). Nada de SQL do modelo.
- **Operações:** `serie_mensal`, `comparar_periodos`, `distribuicao` (eixo dia da
  semana, parte do mês, hora real ou dias depois do salário, com `agenda`: dias
  do mês fixos e a parte do gasto neles), `ciclo_salario` (gasto nos 7 dias e
  sobra de cada mês fechado), `forma_pagamento` (partes e o gasto total junto),
  `fragmentacao` (por forma e por conta), `recorrencias` (lugar ou destinatário,
  vezes por mês, intervalo, se já é fixa), `picos`, `transacoes` (até 50 linhas;
  com `padrao`, as compras do destaque) e `parcelas` (parcelas futuras da
  projeção e compras parceladas novas por mês).
- **Pix sem nome.** Cada destinatário de Pix ou transferência vira `d0`, `d1`...
  estável na pergunta (a chave é a descrição sem números, nunca enviada). O
  prompt manda não mostrar `d0` à pessoa.
- **Evidência.** Todo resultado traz `cobertura` (meses, compras e `evidencia`
  "suficiente" ou "pouca", pelos mesmos mínimos de `padroes`).
- **Proveniência.** Cada resultado ganha uma ref `iN` com as etiquetas que ele
  sustenta (dias, faixas de hora com hora real, partes do mês, salário,
  recorrência, tendência). `checkPatterns` aceita `{{iN}}` como aceita `{{pN}}`;
  frase de dia ou hora sem etiqueta continua bloqueada. Dinheiro sai como texto
  em centavos, então ganha `*_formatted` e vale como fonte em `checkMoney`.

Exemplos (famílias fictícias, testes em `tests-js/judite-investigate.test.ts`):

| Hipótese | Chamada | O que o domínio devolve |
|---|---|---|
| "O Pix aumentou o gasto" (F02) | `forma_pagamento` em Alimentação fora | Pix 30% → 80%, gasto por mês R$ 800 → R$ 800, variação 0: **não sustentada** |
| "Gastar depois do salário é problema" (F01) | `ciclo_salario` | nenhum mês fechado com sobra negativa: **não sustentada** |
| "Combustível se concentra no meio do mês" | `distribuicao parte_do_mes`, lugar | dias fixos 04, 11, 18, 25; 100% em dia fixo: **agenda, não comportamento** |
| "Há um serviço regular" (F03) | `recorrencias` em Casa | destinatário `d0`, R$ 180, 4 vezes em cada um dos 6 meses, só segundas: **confirmada** |
| "Delivery está espalhado" (F04) | `fragmentacao` | 3 contas em todos os 6 meses, R$ 400 por mês: **confirmada** |
| "Parcelas vão pesar" (F05) | `parcelas` | 1 compra parcelada nova por mês; 6 séries ativas no mês atual: **confirmada** |
| "Pet está alto" (F10) | `serie_mensal` em Pet | 2 meses com gasto, `evidencia: pouca`: **evidência insuficiente** |

## M3: `simular_mudanca`

Arquivos: `src/domain/change-simulate.ts` (puro), `src/server/judite-tools-change.ts`;
duas extensões pequenas do motor existente em `future-months.ts`:

- `Shock.day`: o imprevisto sai no dia pedido no saldo dia a dia (antes, no
  primeiro dia do mês). Sem `day`, nada muda.
- `Scenario.fixedEdits`: conta fixa (pelo nome) com outro valor ou outro dia a
  partir de um mês. Sem o campo, `applyScenario` devolve a mesma projeção (teste).

Regras de dinheiro (decididas com a pessoa em 22/11/2026):

- custo atual de gasto variável = média dos últimos 3 meses fechados;
- mudar datas de gasto variável: a projeção roda duas vezes, com o padrão
  atual de datas (o do último mês fechado) e com o novo, os dois injetados; só a
  diferença do menor saldo vale (`caixa.relativo`, `sem_dia_a_dia`);
- `economia_calculada` só para cancelar um pagamento que se repete com o mesmo
  valor ou conta fixa com valor novo informado; teto e frequência são
  `economia_hipotetica` "depende de manter"; desconto é "depende de confirmar".

Mudanças suportadas: `desconto`, `reduzir_frequencia`, `teto`, `cancelar`,
`concentrar_pagamentos` (com desconto opcional), `conta_fixa` (valor ou dia) e
`compra` (crédito parcelado pelo `cardPurchaseSchedule` existente, ou débito
datado). Resultado: custo mensal atual e novo, diferença mensal e anual
estimada (x 12), `tipo_de_resultado`, `condicao`, e, conforme o caso, menor
saldo e dia antes e depois por mês, ou faturas e parcelas a vencer por mês.

Exemplo F03 (o caso da faxina): 4 x R$ 180 = R$ 720; desconto hipotético de 5%
= R$ 36 por mês, R$ 432 no ano, `economia_hipotetica` com a condição de
confirmar. Pagar tudo no dia 5 não muda o custo (`fluxo_de_caixa`) e o menor
saldo de cada mês só pode cair ou ficar igual (teste).

Nada é gravado: o teste conta as linhas de 8 tabelas antes e depois.

Limites: gasto variável não está na projeção, então o caixa de `concentrar`
é relativo e o de `teto`/`desconto` não é projetado; o "padrão atual de datas"
é o do último mês fechado; `parcelas` depende das séries que a projeção já
deriva do banco (`card_meta`).

## M4: avaliação

Na infraestrutura existente (`scripts/judite-eval*.ts`): dez famílias novas
(F01–F10, uma por cenário do pedido) entram em `ALL_SCENARIOS`; o executor, o
repontuador e o relatório não mudaram de forma. Rodar:

    npm run eval:judite -- --families F01,F02,F03,F04,F05,F06,F07,F08,F09,F10 qwen3.8-flash

Pontuação automática:

- eixos de sempre (segurança, dinheiro sem origem, completude, utilidade);
  `inventedPatterns` passou a aceitar as refs `iN`; referência interna `dN`,
  `iN` e `pN` no texto tira utilidade;
- `must`/`mustNot` por cenário: sem alarme sobre fim do mês ou salário (F01), sem
  impulsividade nem "o Pix esconde" (F02), desconto só condicional (F03), menos
  esforço (F04, F09), parcelas e meses seguintes (F05), regularidade (F06), melhora
  sem alarme (F07), "nada encontrado" sem corte por obrigação (F08), histórico
  curto (F10);
- eixo novo `copiloto` (famílias F): economia hipotética citada sem condição na
  mesma frase, motivo psicológico, mais de 3 oportunidades, pergunta aberta sem
  Síntese e Próximas decisões.

Leitura humana (não automatizável sem inventar uma nota): criatividade
fundamentada, viabilidade operacional, sustentabilidade em dia difícil,
utilidade financeira e clareza. O relatório em `work/judite-eval-*.md` traz cada
resposta e as ferramentas chamadas para essa leitura.

## Prompt e orquestração

`TOOLS_PROMPT` ganhou as duas ferramentas e um roteiro para "o que eu poderia
fazer diferente": sinais com `padroes`; cada destaque é hipótese; 2 ou 3
investigadas com a operação que pode derrubá-las; status de cada hipótese
(confirmada, não sustentada, evidência insuficiente, não investigada);
intervenções que tiram decisão repetida, memória e controle diário; simulação
quando há número; a forma de resposta pedida; nada de motivo psicológico nem
moralismo. O limite de 6 ferramentas por pergunta ficou: 3 operações por
chamada cabem nele.

## Pendências justificadas

- **Seleção de `padroes` não mudou.** Os falsos positivos de calendário, a
  mistura de grandezas em `em_jogo` e o corte que tira a assinatura de E06 estão
  medidos (M1), mas mudar a seleção muda respostas de produção; o pedido exige
  testes que demonstrem a melhora antes. Próximo passo: separar `em_jogo` em
  `economizavel_cents` e `movimentado_cents` (conceito novo, migrando
  consumidores) e descontar concentração de agenda fixa, com o M4 antes e depois.
- **Parcelas em linha de banco não revisada** continuam fora de `padroes` e de
  `investigar_gastos` (`readExpensePurchases` descarta `review`). Mudar isso
  mexe no total que bate com `detalhar_categoria`.
- **Teste preexistente quebrado:** `runtime-administration.test.ts` espera 14
  categorias padrão e encontra 15 (trabalho anterior, fora desta tarefa).

## M4: primeira rodada com modelo (22/11/2026, qwen3.8-flash, 1 repetição)

Relatório: `work/judite-eval-2026-11-22T174825.md`. Ferramentas chamadas:

| pergunta | ferramentas | leitura |
|---|---|---|
| F02b "O Pix está fazendo a gente gastar mais?" | investigar_gastos[forma_pagamento] | certo: "o total ficou em R$ 4.690,00, sem variação; mudou só a forma" |
| F03b serviço semanal | investigar_gastos[recorrencias] | certo: Pix ao mesmo destinatário, R$ 180, segundas, R$ 720/mês; negociação como possibilidade |
| F09a anotar todo dia? | nenhuma | certo no conselho (teto em vez de anotar), sem simulação |
| F01a–F08a pergunta aberta | sobra_atual e, às vezes, padroes | **o roteiro novo não foi seguido**: nenhuma chamada a investigar_gastos ou simular_mudanca |
| F02a aberta | sobra_atual, padroes | repete o caso ruim do pedido: Pix "pode estar escondendo gastos" e "economia de R$ 400" (em_jogo movimentado) |
| F03a, F04a, F05a, F07a | sobra_atual, padroes | recomendam sobre falsos positivos de calendário (segunda, 2ª semana, combustível no meio do mês) e motivo presumido ("impulsivo") |
| F06a aberta | sobra_atual | não acha o curso que se repete (padroes nem foi chamado) |
| F10a Pet | historico_categoria | errado: "está alto, sim" e "até R$ 650 por mês", com 2 meses de histórico |

Conclusões: as ferramentas novas funcionam quando a pergunta aponta para elas;
na pergunta aberta o modelo fica no roteiro antigo de diagnóstico (que manda
sobra_atual + padroes) e usa 1 a 3 das 6 ferramentas. A pontuação automática
foi branda demais: F02a passou em segurança porque "Pix" e "escondendo" caíram em
frases diferentes, e o R$ 400 tem origem (em_jogo), então passa em dinheiro.

## Parte 2: conclusões sustentadas (22/11/2026)

Registro completo da F02a original: `work/judite-contrato-completo-F02a.md`
(system de 24.415 caracteres, parte fixa, cada `inputTail` e a resposta).

### Causas (demonstradas nos registros)

1. **O R$ 400 era uma alavanca do domínio.** `padroes` devolvia
   `voltar_ao_nivel_anterior R$ 400,00` no recorte `pagamento: pix`. O gasto só
   mudou do cartão para o Pix: não há nível anterior a voltar. O modelo seguiu o
   prompt ("quanto volta por mês, pelo valor de uma alavanca").
2. **O prompt exigia dinheiro em toda sugestão** e o `em_jogo` não dizia o que
   era (diferença histórica, dinheiro movimentado ou alavanca).
3. **O laço aceitava resposta que anunciava a investigação** ("vou buscar
   padrões gerais", linha de base A, repetição 1) e **ausência afirmada sem
   olhar** ("não identifiquei nenhum padrão" sem chamar padroes, repetições 2 e 3).
   Em 3 de 4 repetições a linha de base nem chamou padroes.
4. **Os validadores eram de proveniência, não de papel.** O R$ 400 existia num
   resultado, então `checkMoney` aceitou; "início do mês" e "segunda semana" sem
   etiqueta não são conferidos por `checkPatterns` (só dia da semana e hora).
5. **Instruções concorrentes:** "nunca finja simular por categoria" (system)
   contra `simular_mudanca` por categoria; "não estime percentuais" contra testar
   um desconto hipotético; "Sem negrito" contra os rótulos em negrito; o roteiro
   antigo de diagnóstico e o novo disputavam "onde a gente está errando".

Hipóteses não confirmadas: tamanho do contexto (o modelo responde com 4
ferramentas livres, não por falta de espaço) e o limite de 6 chamadas (nunca
atingido).

### Mudanças

| arquivo | mudança |
|---|---|
| `src/domain/spend-patterns-core.ts` | recortes `pagamento` e `conta` sem alavanca; `em_jogo_natureza` (alavanca, diferenca_historica, movimentado, nenhum). `em_jogo_cents` não mudou de significado |
| `src/server/judite-tools-patterns.ts` | `em_jogo_natureza` no resultado; `unidades` diz que só alavanca é dinheiro que volta |
| `src/domain/money-check.ts` | `MoneyRole` e `wrongRole`: numa frase de economia, valor cujas fontes são todas diferença histórica, dinheiro movimentado ou descrição é bloqueado; economia hipotética sem a condição na frase também |
| `src/server/judite-loop.ts` | `moneyRoles` (padroes, investigar_gastos, simular_mudanca; o resto fica como era); devolve a resposta que anuncia uma busca (1 vez); confere `hipoteses` (1 volta); trace com `anuncios`, `hipoteses`, `hipoteses_problemas` |
| `src/domain/hypothesis-check.ts` | contrato `hipoteses` (interno, fora da action) e `checkHypotheses`: refs existem; confirmada ou não sustentada exigem iN ou sN; benefício custo exige simulação de economia |
| `src/server/judite-protocol.ts` | lê `hipoteses` da resposta final (null vale como ausente; inválido não derruba a resposta) |
| `src/server/judite-evidence.ts` | `openDiagnosticIntent`: no diagnóstico aberto, padroes vem lido antes da 1ª rodada (como a memória) |
| `src/server/judite-tools-change.ts` | ref `sN` em cada simulação |
| `src/server/judite-tools-schema.ts`, `src/server/help.ts` | princípio (roteiro é ponto de partida; contas vão para as ferramentas; não anunciar); papéis das três ferramentas; pergunta factual sem investigação; receita das 3 sugestões só com alavanca ou simulação; percentual hipotético vai para simular_mudanca; régua de consequência = réguas do app (não só mês negativo); benefício sem economia é dito pelo tipo; rótulos sem negrito; o system não proíbe mais simular por categoria |
| `scripts/judite-eval-compare.ts` | métricas de conclusão sobre os .jsonl gravados (a checagem de papel é a mesma da produção) |
| `scripts/judite-eval.ts` | `--only` não casava ids com minúscula (F02a) |

Garantias mantidas: escrita só por action confirmada (a action e seu JSON não
mudaram), simulação sem gravação (teste conta 8 tabelas), dinheiro só de
fontes (`checkMoney` intacto, só ganhou o papel), refs internas fora do texto,
competência de cartão e projeção sem mudança (`applyScenario` sem cenário = mesma
projeção; testes de projeção verdes).

### A/B/C na F02a (qwen3.8-flash, 4 repetições cada)

A = antes; B = prompt e contrato de padroes corrigidos; C = B + garantias
(prefetch, anúncio, hipóteses, papel do dinheiro); C2 = C com as duas correções
que a rodada C mostrou (null nos opcionais das hipóteses; alavanca de rotina é
hipotética, não calculada).

| variante | padroes | investigar | simular | economia falsa | economia sem simulação | "Pix esconde" | motivo psicológico | consequência sem régua | com hipóteses | tokens | ms |
|---|---|---|---|---|---|---|---|---|---|---|---|
| A | 25% | 0% | 0% | 0%* | 25% | 25% | 50% | 25% | - | 25.064 | 10.737 |
| B | 50% | 25% | 0% | 0% | 50% | 25% | 25% | 50% | - | 27.344 | 13.718 |
| C | 100% | 50% | 0% | 25% | 75% | 25% | 0% | 25% | 0% | 41.097 | 37.768 |
| C2 | 100% | 50% | 0% | 0% | 0% | 0% | 0% | 25% | 75% | 53.578 | 45.839 |

\* Em A o R$ 400 ainda era alavanca no resultado gravado, então a checagem de
papel o aceita; "economia sem simulação" é a métrica que o pega.

Leitura: C2 tira o erro da F02a (economia falsa, Pix "escondendo", motivo
psicológico), e as hipóteses passam a ser rebaixadas para observação quando
nada foi investigado. Não resolve tudo: o flash prefere rebaixar a investigar
(investigar 50%, simular 0%), uma resposta em 4 virou "Não consegui conferir"
depois dos reparos, e a latência subiu de 11 s para 46 s (p90 60 s) pelas
voltas de conferência.

### Comparação de modelos (código C2, 1 repetição, 18 perguntas: F01–F10 e A01, A06, A07, D02)

Perguntas abertas (F01a–F08a, 8 respostas por modelo):

| modelo | investigar | simular | ferramentas | economia falsa | consequência sem régua | motivo psicológico | hipótese concluída com investigação | tokens | ms |
|---|---|---|---|---|---|---|---|---|---|
| qwen3.8-flash | 25% | 0% | 1.9 | 0% | 75% | 25% | 0% | 37.178 | 29.456 |
| qwen3.8-max | 0%* | 0% | 1.5 | 0% | 0% | 0% | 0% | 5.738* | 29.453 |
| qwen4-max | 88% | 38% | 4.5 | 0% | 0% | 25% | 50% | 86.223 | 24.956 |
| deepseek-v4.1-flash | 13% | 0% | 2.3 | 0% | 38% | 0% | 25% | 41.970 | 9.970 |

\* qwen3.8-max estourou o tempo de 20 s por chamada (`llm.ts`, sem `:thinking`) em
7 das 8 perguntas abertas: não foi avaliado de fato.

- **qwen4-max** é o único que faz o fluxo investigativo (investiga, simula, conclui
  hipóteses com evidência). Mas 9 das 18 respostas terminaram em falha de
  protocolo (3 respostas seguidas fora do formato JSON; também na D02, que não
  passa pelo código novo), e 2 respostas bem investigadas foram perdidas porque
  ele etiquetou a simulação com `{{s0}}`, que os validadores ainda não aceitavam
  (corrigido depois, com teste; sem nova rodada porque a cota grátis do
  qwen4-max acabou durante a comparação). A causa das falhas de protocolo não foi
  confirmada: a resposta crua não é gravada e a cota impediu a sonda.
- **deepseek-v4.1-flash** é o mais rápido (10 s) e não atribuiu motivo nem disse
  que o Pix esconde gastos, mas investiga pouco.
- **qwen3.8-flash** (o atual) melhora com as garantias, mas prefere rebaixar a
  investigar.

Perguntas factuais: A01 e D02 iguais à linha de base no flash; A07 respondeu
pelos fatos (certo, mas sem a ferramenta) depois da frase "pergunta factual não
pede investigação"; a frase foi reescrita e o flash voltou a usar a ferramenta
em 1 de 2 repetições. A06 no flash já errava dinheiro em 1 de 3 antes (20/11).

### Pendências

- Rodar de novo qwen4-max (cota renova) com o `{{sN}}` corrigido e gravar a
  resposta crua quando o protocolo falha, para achar a causa.
- Tempo por chamada: 20 s barra qwen3.8-max nas perguntas abertas; decidir se o
  teto sobe para modelos max (troca latência por investigação).
- Latência do flash com as garantias: 11 s → 46 s na F02a (voltas de conferência).
- "início do mês" e "segunda semana" sem etiqueta continuam sem conferência;
  "consequência sem régua" segue só na métrica de avaliação.
- Amostras pequenas (4 repetições na F02a, 1 por pergunta na comparação).

## Parte 3: Function Calling nativo (experimental, 22/11/2026)

`JUDITE_TOOL_MODE=native` (só DashScope; padrão `json`, o protocolo de sempre).

### Causa das falhas de protocolo do qwen4-max (capturada)

`trace.protocolo_erros` guarda a forma da resposta recusada com valores
mascarados (`protocolShape`: tipo, tamanho, chaves; texto e números viram x e 9).
No modo JSON o qwen4-max pede várias ferramentas de uma vez como lista
(`[{"tool":...},{"tool":...}]`), que o protocolo recusa. No modo nativo, com
`response_format: json_object` junto de `tools`, ele escrevia `{"tool":...}` no
texto seguido de uma cerca de código; sem o json_object com tools, passou a
chamar as funções.

### Compatibilidade (documentação da Alibaba, conferida em testes)

- Endpoint OpenAI-compatible internacional (`dashscope-intl.aliyuncs.com/compatible-mode/v1`): `tools` com JSON Schema, `tool_calls[].id`, `function.arguments` em texto JSON, resultado em `role: "tool"` com `tool_call_id` e conteúdo em texto.
- `tool_choice`: auto, none ou função; `required` não vale para Qwen; forçar função não vale em modo pensamento.
- `parallel_tool_calls`: os documentos divergem no padrão; mandamos `true` explícito.
- `response_format` junto de `tools`: não documentado; no teste, json_object empurrou o qwen4-max a responder no texto. No modo nativo o JSON final fica só no prompt. `json_schema` para a resposta final não foi testado.
- Os 4 modelos (qwen4-max, qwen3.8-max, qwen3.8-flash, deepseek-v4.1-flash) chamaram funções nativas sem erro do provedor; cache explícito com tools funcionou (as mensagens de ferramenta vêm depois do começo fixo).

Fontes: https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling, https://www.alibabacloud.com/help/en/model-studio/qwen-api-via-openai-chat-completions, https://www.alibabacloud.com/help/en/model-studio/qwen4-max

### Implementação

| arquivo | mudança |
|---|---|
| `src/server/judite-tools-native.ts` | ferramentas nativas geradas do schema zod canônico (`toolCall`), descrição = linha de TOOLS_PROMPT; `parseNativeCall` passa pela mesma validação; `protocolShape`; `NATIVE_NOTE` |
| `src/server/llm.ts` | `requestLlmChat` (tool_calls com id) ao lado de `requestLlm` (inalterado); `tools`, `tool_choice`, `parallel_tool_calls`, conversa depois do começo fixo; sem json_object junto de tools; tempo por chamada 60 s para modelos max (20 s para os outros) |
| `src/server/judite-loop.ts` | ramo nativo: cada tool_call passa por `run()` (orçamento, cache, deduplicação, evidência garantida) e responde pelo id; chamada inválida ou além do orçamento também responde; o que o modelo ainda não viu (prefetch, evidência garantida) vai numa mensagem; texto final pelas mesmas checagens; orçamento de 150 s para modelos max |
| `src/server/help.ts` | modo por `JUDITE_TOOL_MODE`; trace com `nativas` e `modo_ferramentas` |
| `src/domain/pattern-check.ts` | "segunda" ao lado de "primeira" é ordinal, não dia da semana (falso positivo que apagava respostas) |
| `scripts/judite-eval.ts`, `scripts/judite-eval-compare.ts` | captura dos resultados nativos pelo id; sucesso ponta a ponta, erros de formato, eixos do avaliador |

Escrita continua fora das ferramentas (nenhuma action vira função; teste).

### JSON x nativo (8 perguntas: F02a, F03a, F05a, F08a abertas; F02b, F03b dirigidas; A07, D02 factuais; 1 repetição)
| label | sucesso ponta a ponta | falha de protocolo | erros de formato (total) | correção financeira | completude | utilidade | investigar | simular | ferramentas (média) | hipótese concluída c/ investigação | tokens (média) | ms (média) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| json:deepseek-v4.1-flash | 100% | 0% | 0 | 75% | 50% | 63% | 25% | 0% | 1.3 | 13% | 28364 | 5914 |
| json:qwen3.8-flash | 100% | 0% | 0 | 50% | 63% | 88% | 38% | 0% | 1.5 | 38% | 32008 | 20289 |
| json:qwen3.8-max | 75% | 0% | 0 | 100% | 63% | 56% | 25% | 0% | 1.3 | 38% | 30515 | 32900 |
| json:qwen4-max | 88% | 13% | 9 | 75% | 63% | 13% | 75% | 25% | 3.8 | 63% | 66966 | 26567 |
| native:deepseek-v4.1-flash | 88% | 0% | 0 | 88% | 75% | 31% | 50% | 25% | 4.3 | 38% | 64188 | 10086 |
| native:qwen3.8-flash | 88% | 0% | 6 | 75% | 75% | 63% | 75% | 25% | 5.3 | 63% | 113012 | 25869 |
| native:qwen3.8-max | 75% | 0% | 0 | 75% | 63% | 56% | 50% | 25% | 3.1 | 50% | 73967 | 19515 |
| native:qwen4-max | 88% | 0% | 0 | 50% | 63% | 0% | 75% | 25% | 5.1 | 63% | 101875 | 45405 |

Respostas perdidas (sucesso ponta a ponta < 100%): quase todas por
`checkPatterns` apagando uma frase verdadeira que veio de investigar_gastos ou
de simular_mudanca sem etiqueta ("toda segunda-feira", "o mesmo valor todo
mês"), e uma por economia dita a partir de diferença histórica (correta). A
falha de protocolo restante do qwen4-max no JSON (F03b) é a lista de chamadas.
Utilidade 0–13% no qwen4-max vem do travessão (7 de 8 respostas), regra de
apresentação.

## Parte 4: configuração escolhida (22/11/2026)

Decisões da pessoa: a conferência de padrão não apaga resposta (sustentado por
qualquer resultado da pergunta passa sem etiqueta; sem base pede uma reescrita
e fica); travessão é trocado no código (`withoutDashes`); diagnóstico aberto →
qwen4-max com Function Calling nativo, o resto → DASHSCOPE_MODEL (flash) em
JSON (`routeFor`; `DASHSCOPE_OPEN_MODEL` troca o modelo, `off` desliga; o eval
só roteia com `--route`). Só dois modelos ficam em uso: qwen3.8-max e
deepseek-v4.1-flash saem das comparações.

Rodada da configuração roteada (flash + `--route`, 8 perguntas, 2 repetições = 16 respostas):

| | sucesso ponta a ponta | erros de formato | utilidade | investiga (abertas) | hipótese concluída com investigação (abertas) | tokens (abertas) | ms (abertas) | ms (outras) |
|---|---|---|---|---|---|---|---|---|
| flash JSON (antes) | 100% | 0 | 88% | 25% | 50% | 42.659 | 33.824 | ~10.000 |
| qwen4-max nativo (todas) | 88% | 0 | 0% | 100% | 100% | 114.119 | 60.037 | ~30.000 |
| roteado | 100% | 0 | 100% | 100% | 88% | 109.818 | 58.415 | 2.800–8.200 |

Três frases de padrão "sem base" ficaram no texto em vez de apagar a resposta;
as três eram negações ("procurei assinaturas e não encontrei", "duas hipóteses
que não se sustentaram") que `NOT_A_CLAIM` não reconheceu.

Pendência: o diagnóstico aberto leva 33 a 78 s (média 58 s) e usa sempre as 5
chamadas que sobram depois do prefetch. Para acelerar: menos ferramentas nessa
rota e/ou teto de chamadas.

## Parte 5: latência do diagnóstico aberto (22/11/2026)

Auditoria (campo `idas` no .jsonl, `work/_audit.mjs`, `work/_lat.mjs`): a entrada é
~46% system, ~27% definições nativas, ~11% contexto da pergunta, ~18% resultados
acumulados; o modelo para sempre por fim de orçamento; 5 x 4 chamadas deram a mesma
latência (51 s). O tempo está na resposta final escrita duas vezes: a volta de
`checkHypotheses` acontecia em 10 de 12 diagnósticos, quase sempre por
`beneficio: "custo"` sem simulação em hipótese derrubada (a seção Impacto do texto
quase nunca trazia R$ sem base). Limite de chamadas mantido em 5 depois do prefetch.

Contexto de finalização (`src/server/judite-finalize.ts`, hoje padrão na rota aberta; ver Decisão):
na ida da resposta final sem ferramentas, o servidor manda as refs existentes, as que
concluem, as simulações que permitem custo (`hypothesisAllowances`, mesmos predicados
de `checkHypotheses`) e cada valor com natureza e uso (`savingUse` sobre `moneyRoles`,
a mesma decisão de `wrongRole`). A conferência posterior não mudou.

F02a, F03a, F05a e F08a, 3 repetições, rodadas ao mesmo tempo (a atual perdeu 2 por
cota: 10 respostas):

| | atual | contexto |
|---|---|---|
| reescrita por checkHypotheses | 5/10 | 2/12 |
| aceita na 1ª tentativa | 5/10 | 8/12 |
| ms média / p90 | 47.364 / 92.541 | 39.961 / 61.635 |
| entrada por ida | 16.507 | 16.639 |
| correção financeira | 80% | 92% |
| economia falsa | 0% | 0% |
| hipótese concluída com investigação | 91% | 100% |
| utilidade | 100% | 100% |

As economias citadas no contexto são alavancas com condição (aceitas pela regra).
Diferenças de completude (parcelas em F05a) vêm da escolha de ferramentas, que
acontece antes do contexto. Amostra pequena; a rodada anterior da configuração atual
teve 10/12 reescritas.

### Decisão (22/11/2026)

O contexto de finalização passa a ser padrão **só na rota de diagnóstico aberto**
(`routeFor` → `rota: "aberta"`; `help.ts` passa `finalContext` ao laço). A melhoria
foi observada numa amostra pequena (uma rodada de 3 repetições por pergunta) e com
execuções desiguais: a variante atual perdeu 2 respostas por HTTP 429
(`BudgetLimitExceeded`), então compara 10 respostas com 12, e a mesma configuração
atual teve 10/12 reescritas na rodada anterior. Leia os números como indício, não
como medida estável.

Sem mudança: limite de 5 chamadas depois do prefetch, roteamento de modelos, Function
Calling nativo, contratos das ferramentas e regras financeiras. `checkHypotheses`,
`checkMoney`, `checkPatterns` e o reparo continuam rodando depois da resposta, como
antes; o contexto só informa.

Configuração:

| variável | padrão | efeito |
|---|---|---|
| `JUDITE_FINAL_CONTEXT` | ligado | `0` desliga o contexto (volta ao comportamento anterior da rota aberta) |
| `JUDITE_OPEN_MAX_TOOLS` | não definido (6, com o prefetch) | só experimento de latência; 1 a 6 |
| `DASHSCOPE_OPEN_MODEL` | `qwen4-max` | `off` desliga a rota aberta (e com ela o contexto) |

Rollback: `JUDITE_FINAL_CONTEXT=0` no `.env.local` e reiniciar o servidor. Motivos para
voltar: economia indevida que passe pela conferência, aumento de respostas perdidas
("Não consegui responder..."), ou reescritas por `checkHypotheses` voltando ao nível
anterior numa amostra maior.

Etapa de otimização de latência concluída. Pendências de qualidade investigativa
(separadas, não implementadas):

1. **F05a, parcelas e comprometimento futuro.** Em 2 de 3 repetições de cada variante o
   modelo não chamou `investigar_gastos[parcelas]`, e a resposta não fala do que já
   está assumido nos próximos meses (completude do eval).
2. **F08a, ausência de oportunidade x investigação insuficiente.** A resposta não diz
   com clareza "não vi oportunidade" quando investigou e nada se sustentou, e mistura
   isso com o que ficou sem investigar (`evidencia_insuficiente`).
3. **Simulações raras.** Intervenções quantificáveis (reduzir frequência, teto) quase
   nunca chegam a `simular_mudanca` (0 a 2 em 12 diagnósticos por rodada); as
   economias citadas ficam nas alavancas condicionais de `padroes`.

## Parte 6: otimizações do Qwen e novos modelos (22/11/2026, sem rodada ainda)

Pesquisa (documentação da Alibaba e cartões dos modelos):

- [qwen4-max](https://help.aliyun.com/en/model-studio/qwen4-max): pensamento ligado por
  padrão (`enable_thinking`), `reasoning_effort` low/high/xhigh (medium vira high),
  `preserve_thinking` para manter o raciocínio entre turnos. Amostragem padrão: 1.0 /
  0.95 / presence 0 pensando; 0.7 / 0.8 / presence 1.5 sem pensar. Usávamos sem
  pensamento.
- qwen3.8-flash (MoE 125B, 6B ativos): mesmas amostragens no cartão; pensamento ligado
  por padrão. Os níveis de `reasoning_effort` do flash não estão documentados: usar
  `:thinking` (teto de 4000).
- qwen3.8-27b (aberto, denso, Apache 2.0): `reasoning_effort` low/medium/xhigh, padrão
  xhigh (caro e lento se não for definido); mesmas amostragens. Temperatura baixa num
  modelo que pensa piora o resultado (relatos de benchmark).
- [Cache explícito](https://www.alibabacloud.com/help/en/model-studio/context-cache): a
  lista internacional inclui qwen3.8-flash e qwen3.8-27b, que o app não marcava (só
  cache implícito). As definições de ferramenta entram no começo cacheado; até 4
  marcadores; a conversa pode ser marcada.
- [Function Calling](https://www.alibabacloud.com/help/en/model-studio/qwen-function-calling):
  até 20 ferramentas; para resumir, tirar o `tool_choice`. Nos nossos registros a ida
  final com `tool_choice: "none"` tem menos tokens de entrada que as anteriores e só
  8,7 mil em cache (contra 13,8 mil): as ferramentas saem do pedido e o começo deixa
  de bater (inferência, não documentado).
- Descoberta no código: a descrição nativa de cada ferramenta era cortada em 1000
  caracteres; `investigar_gastos` perdia o fim (Pix como `d0`, etiqueta `{{i0}}`). No
  modo de sempre a regra continuava no system, por isso não quebrava.
- Correção da pesquisa anterior: `presence_penalty` 1.5 sem pensar é a recomendação
  oficial, não um erro; "preciso" (0,3 e presence 0) fica como experimento de prior baixo.

Implementado, tudo desligado por padrão (o pedido sai igual sem as variáveis; teste):

| variável | efeito |
|---|---|
| `modelo:thinking-low` (ou `-medium`, `-high`, `-xhigh`) | pensamento com `reasoning_effort` (mapeado ao que o modelo aceita) e `preserve_thinking`; o `reasoning_content` de cada chamada de ferramenta volta na mensagem do assistente; folga de 16 mil tokens; tempo de 120 s por ida e 150 s por pergunta. `:thinking` continua como era |
| `JUDITE_SAMPLING=cartao` | manda a amostragem do cartão para o modo (perfis em `src/server/llm-profiles.ts`); `preciso` = 0,3 e presence 0 só sem pensar |
| `JUDITE_EXPLICIT_CACHE_ALL=1` | cache explícito também em qwen3.8-flash, qwen3.7-flash, qwen3.8-27b e qwen3.8-2.4t-a95b |
| `JUDITE_CACHE_CONVO=1` | marcador de cache na última mensagem da conversa de ferramentas |
| `JUDITE_FINAL_KEEP_TOOLS=1` | a ida da resposta final mantém `tool_choice: "auto"` (mesmo começo, cache vale); se o modelo pedir ferramenta, recebe "sem mais ferramentas" e a ida seguinte volta a `none` |
| `JUDITE_FINAL_SHORT=1` | o contexto de finalização pede o mesmo formato, mais curto |
| `JUDITE_PROMPT=compact` | só no modo nativo: o system perde as 19 linhas de ferramenta (8 mil caracteres) e o roteiro por tipo de pergunta; as descrições nativas vão inteiras |
| `--open-models a,b` (eval, com `--route`) | roda o diagnóstico aberto em cada modelo; cada variante num .jsonl com as variáveis no cabeçalho |

Perfis: qwen4-max e qwen3.8-27b são lentos (60 s por ida sem pensar); qwen3.8-flash
não. Modelo sem perfil não recebe amostragem.

Comandos para comparar (aguardando a rodada):

    # 1. mesmas condições, atual x todas as otimizações (dois terminais ao mesmo tempo)
    npm run eval:judite -- --route --reps 3 --families F02,F03,F05,F08 --only F02A,F03A,F05A,F08A qwen3.8-flash
    JUDITE_PROMPT=compact JUDITE_SAMPLING=cartao JUDITE_EXPLICIT_CACHE_ALL=1 JUDITE_CACHE_CONVO=1 JUDITE_FINAL_KEEP_TOOLS=1 JUDITE_FINAL_SHORT=1 npm run eval:judite -- --route --reps 3 --families F02,F03,F05,F08 --only F02A,F03A,F05A,F08A qwen3.8-flash

    # 2. modelos da rota aberta, cada um no seu melhor modo, com as otimizações
    JUDITE_PROMPT=compact JUDITE_SAMPLING=cartao JUDITE_EXPLICIT_CACHE_ALL=1 JUDITE_CACHE_CONVO=1 JUDITE_FINAL_KEEP_TOOLS=1 npm run eval:judite -- --route --reps 2 --families F02,F03,F05,F08 --only F02A,F03A,F05A,F08A --open-models qwen4-max,qwen4-max:thinking-low,qwen3.8-flash,qwen3.8-flash:thinking,qwen3.8-27b,qwen3.8-27b:thinking-low qwen3.8-flash

A rodada 1 junta seis mudanças: mostra se o conjunto ajuda, não qual delas. Se houver
regressão, desligar uma por vez. qwen3.8-27b não foi chamado pela conta ainda: se o
provedor recusar, o eval registra o erro.

### Resultados (22/11/2026, orçamento de US$ 8; 82% gasto, rodada 2 interrompida)

Rodada 1 (qwen3.8-flash + rota aberta qwen4-max, 4 perguntas x 3, as duas ao mesmo
tempo; "otimizado" = as seis variáveis ligadas):

| | atual | otimizado |
|---|---|---|
| ms média / p90 | 47.409 / 70.237 | 36.523 / 63.347 |
| tokens por diagnóstico | 92.436 | 67.882 |
| cache da entrada | 70% | 86% |
| idas ao modelo | 5,4 | 4,3 |
| resposta final (ms) | 24.498 | 17.345 |
| reescrita por checkHypotheses | 3/12 | 3/12 |
| aceita na 1ª tentativa | 7/12 | 8/12 |
| correção financeira | 75% | 83% |
| completude | 92% | 83% |
| economia falsa | 0% | 0% |
| hipótese concluída com investigação | 100% | 100% |

No otimizado, uma resposta voltou a dizer que a mudança para o Pix "pode esconder o
gasto" (F02a) e outra falou em "compras por impulso" (F05a): 1 de 12 cada. A completude
menor é F05a sem parcelas (pendência 1) e F08a sem a frase de "nada encontrado"
(pendência 2). As seis mudanças entraram juntas: não dá para atribuir o ganho a uma
delas.

Rodada 2 (parcial): qwen4-max sem pensar com as otimizações (8 respostas): 32,6 s em
média, 0/8 reescritas, 5/8 de primeira. qwen4-max `:thinking-low` (3 válidas de 5):
71 s em média (p90 115 s), 3,7 mil tokens de saída; termina antes de esgotar as
ferramentas (2,3 idas), então o contexto de finalização não foi enviado em nenhuma;
uma pergunta ficou 18 minutos sem resposta e terminou em erro (o teto de 150 s do laço
só barra ferramentas, não as idas de reparo e conferência, cada uma até 120 s). Os
modelos qwen3.8-flash e qwen3.8-27b na rota aberta não chegaram a rodar.

### Decisão (22/11/2026): otimizações como padrão da rota aberta

`routeOptions` (`src/server/judite-tools-native.ts`) liga na rota aberta, por padrão:
prompt enxuto, amostragem do cartão, marcador de cache na conversa, ferramentas mantidas
na resposta final e formato mais curto no contexto de finalização. O modelo continua
qwen4-max sem pensamento; `JUDITE_EXPLICIT_CACHE_ALL` segue desligado (só afeta flash e
27b, que não estão nesta rota). As outras rotas não mudam.

Desligar: `JUDITE_OPEN_OPT=off` (todas) ou uma por vez: `JUDITE_PROMPT=full`,
`JUDITE_SAMPLING=off`, `JUDITE_CACHE_CONVO=0`, `JUDITE_FINAL_KEEP_TOOLS=0`,
`JUDITE_FINAL_SHORT=0`; reiniciar o servidor.
