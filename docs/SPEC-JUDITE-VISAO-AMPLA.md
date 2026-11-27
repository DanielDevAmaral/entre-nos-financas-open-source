# Spec: Judite com visão ampla (padrões e sugestões)

Continua `SPEC-JUDITE-COPILOTO.md` (Fase 6), `SPEC-JUDITE-MEMORIA.md` (Fase 7) e as correções da Fase 7.5. Pedido da Alexia em 20/11/2026. Status: **proposta, aguardando aprovação**. Nada desta spec foi implementado.

## Por que isso existe

A Alexia, nas palavras dela: "as coisas que a gente consegue calcular, manualmente, a gente está calculando, mas isso é um dado estático. O que eu quero é a visão da IA em cima desses dados, para fazer com que o meu dinheiro passe a sobrar."

Hoje a Judite responde bem o que já está numa tela: quanto sobra, quanto foi gasto numa categoria, o que falta pagar. Isso o casal já vê sozinho. O que o casal não vê é o **comportamento** por trás dos números. Exemplos do que ela quer ouvir:

- "Vocês pedem delivery mais em dia útil, principalmente na segunda."
- "Metade do gasto com mercado é em compras pequenas de fim de semana."
- "Quase todo o gasto acima do normal acontece na semana antes do salário."

Cada observação vem com uma sugestão do que fazer diferente e quanto isso devolve por mês. **A Judite sugere, não decide.** Nenhuma sugestão grava nada sem a prévia e o Confirmar que já existem.

A Judite não acha esses padrões hoje por dois motivos:

1. **Nenhuma ferramenta calcula padrão.** As ferramentas devolvem totais e listas. Achar padrão numa lista exige contar e comparar, e a regra é que a Judite nunca calcula dinheiro, porque o modelo erra soma (os "R$ 831.470" da Fase 5).
2. **O app joga a hora fora.** O Pluggy manda data e hora (`t.date`), e `src/server/pluggy.ts` linha 208 guarda só o dia: `transaction_date: dateOnly(t.date.slice(0, 10))`. Sem a hora não dá para ver "depois das 22h" nem "no almoço".

## Regras que não mudam

- A ferramenta nova só lê.
- O servidor calcula todo número: contagens, médias, proporções e o valor que volta por mês. O modelo escolhe o que olhar, interpreta e escreve.
- Todo valor em reais na resposta passa por `checkMoney`, com a proveniência da Fase 7.5. Só campo `*_formatted` de ferramenta conta como apurado.
- **Mesma população de `detalhar_categoria`.** As compras vêm da mesma leitura que `categoryDetailTool` usa em `src/server/judite-tools-movements.ts`: `rowsIn` mais `visibleMovements` com `filter: "expense"`, sem os itens em revisão. Essa leitura é extraída para uma função compartilhada pelas duas ferramentas, sem segunda cópia. O total de uma categoria em `padroes` tem que bater com `detalhar_categoria` no mesmo período.
- Privacidade: nome do lançamento por `promptLabel`. Pix e transferência viram "Pix enviado" e ficam fora do ranking de lugares.
- Nada de "quem gastou": o app não registra autor e a Alexia disse que não importa.
- **Regra da dependência:** a mudança da Alexia na regra dos cartões (compra de cartão sempre confirmada, estorno abate a fatura, cartão sem fechamento conta pelo mês da compra) muda quais compras de cartão entram nessa leitura. A validação na cópia só acontece depois dela.

## Parte 1: guardar a hora da transação

### O que muda no banco

Migration nova `db/migrations/038_bank_transaction_time.sql`, só aditiva:

```sql
ALTER TABLE bank_transactions ADD COLUMN IF NOT EXISTS transaction_at timestamptz;
```

- Opcional (`NULL` para o que veio antes e para lançamento manual).
- Nenhum `UPDATE`, `DELETE` ou troca de tipo. Nenhuma tela existente lê a coluna.
- **Aviso antes de reiniciar:** reiniciar o app real aplica a 038. É uma coluna vazia, mas o assistente avisa antes de qualquer reinício com a migration pendente.

### O que muda na sincronização

- `remoteTransaction` em `src/server/pluggy.ts` passa a devolver também `transaction_at: t.date` (o ISO completo, com fuso). `transaction_date` continua exatamente como está.
- O `INSERT ... ON CONFLICT` em `src/server/banks.ts` (por volta da linha 558) grava `transaction_at` e, no `DO UPDATE`, usa `transaction_at=COALESCE(excluded.transaction_at, bank_transactions.transaction_at)`. Diferente de `transaction_date`, vale também para transação já salva: é metadado, não muda valor, data nem categoria.
- **Risco confirmado no código:** `observationHash` (`banks.ts` linha 536) faz hash de todos os campos da observação, exceto `provider_status` e `card_meta`. Se `transaction_at` entrar no hash, **toda transação já salva muda de hash na próxima leitura e é marcada como alterada pelo banco**, e a casa recebe uma fila de revisões falsas. `transaction_at` tem que ser excluído do hash, como `card_meta`. Teste obrigatório.

### Histórico

As transações antigas ganham a hora quando a próxima sincronização as lê de novo. O Pluggy devolve cerca de 12 meses. Não há backfill por script nem escrita no banco por fora.

### Hora falsa

Em muitos bancos a hora não é real: todas as transações vêm à meia-noite de Brasília (`T03:00:00.000Z`) ou à meia-noite UTC. Pix e débito costumam ter a hora certa. Compra de cartão muitas vezes não.

Função pura nova `timeQuality(times)` em `src/domain/spend-patterns.ts`, por conta bancária:

| Situação na conta | Resultado | O que a ferramenta faz |
|---|---|---|
| Menos de 20 transações com `transaction_at` | `insuficiente` | Usa só a data |
| 80% ou mais caem no mesmo horário (até o minuto) | `sem_hora` | Usa só a data |
| Resto | `com_hora` | Usa a hora, convertida para `America/Sao_Paulo` |

A ferramenta informa ao modelo a parte do gasto analisado que tinha hora real (`cobertura_hora`). Se for abaixo de 50%, os padrões de hora não aparecem.

### Hipótese a medir, não a corrigir aqui

Hoje `transaction_date` é o dia em UTC. Um Pix às 22h30 em Brasília é 01h30 UTC do dia seguinte e pode estar gravado com a data do dia seguinte. Quando a hora existir, a ferramenta usa o dia de Brasília. A data das outras telas **não muda nesta spec**. Se a medição confirmar a diferença, isso vira uma decisão separada.

## Parte 2: ferramenta `padroes`

Pedido da Alexia: "olha os dados existentes e avalia todo tipo de padrão que se pode calcular de maneira estática. Por categoria, por cartão, dia e hora da semana, dia útil, momento, tudo."

A ferramenta varre os gastos do período por **todos os recortes** e **todos os eixos de tempo** que os dados permitem. Ela mede cada combinação e devolve só o que passa no teste contra padrão inventado, ordenado pelo dinheiro em jogo. Não é um motor configurável: é uma lista fechada de análises, num módulo puro.

### O que cada gasto traz (dados que já existem)

| Campo | De onde vem hoje |
|---|---|
| Data | `Movement.date` |
| Hora (opcional) | `bank_transactions.transaction_at` (Parte 1) |
| Valor | `Movement.amount` |
| Categoria e se ela é essencial ou protegida | `Movement.category`, `categories.essential`, notas da casa (`CategoryEveryday`) |
| Etiqueta | `Movement.tag` |
| Conta ou cartão | `Movement.account`, `Movement.cardLabel` |
| Lugar | `promptLabel(row)`. Pix e transferência viram "Pix enviado" e ficam fora deste recorte |
| Forma de pagamento | derivada: cartão de crédito (`cardLabel` ou conta `card`), Pix (descrição), débito ou boleto (o resto, conta corrente) |
| Tipo do gasto | `fixed` (conta fixa), parcela (`card_meta.installment_number`), agendado (`scheduled`), avulso (o resto) |
| Salário | a data em que a renda principal entrou em cada mês, pelas regras de renda que a casa já cadastrou (`income_rules`, com `matchIncome` em `src/domain/income-detection.ts`). Sem regra cadastrada, as análises do ciclo do salário não rodam e a ferramenta diz isso |

### Recortes

Cada análise roda para a casa inteira e para cada grupo destes recortes:

1. categoria;
2. etiqueta (dentro da categoria);
3. conta ou cartão;
4. lugar;
5. forma de pagamento;
6. tipo do gasto. As contas fixas e as parcelas entram só nas análises de comprometimento (abaixo), não nas de comportamento, porque a data delas não é escolha da casa.

### Eixos de tempo

| Eixo | Cortes |
|---|---|
| Dia da semana | segunda a domingo |
| Dia útil ou fim de semana | sábado e domingo contra o resto. Feriado fica fora: o app não tem calendário de feriados |
| Parte do mês | início (dias 1 a 10), meio (11 a 20), fim (21 em diante) |
| Ciclo do salário | 7 dias depois do salário, meio do ciclo, 7 dias antes do próximo salário |
| Semana do mês | 1ª a 5ª semana |
| Hora do dia | só com hora real: madrugada (0h a 6h), manhã (6h a 11h), almoço (11h a 14h), tarde (14h a 18h), noite (18h a 22h), tarde da noite (22h em diante) |
| Dia da semana × hora | só com hora real; por exemplo "segunda à noite" |
| Mês | evolução mês a mês e mês fora da curva. Sazonalidade só com 12 meses fechados |

### Análises

| # | Análise | O que mede | Exemplo de destaque |
|---|---|---|---|
| 1 | Concentração no tempo | para cada recorte × eixo, a parte do gasto em cada corte comparada com o que seria esperado (`indice` = parte observada ÷ parte esperada pelo número de dias do corte) | Delivery: segunda tem índice 1,9 |
| 2 | Tendência | compras por mês, valor médio por compra e total, comparando a metade recente do período com a anterior. Diz se subiu a frequência, o valor médio ou os dois | Lazer: de 6 para 10 compras por mês, valor médio igual |
| 3 | Concentração em lugares | parte do total nos 3 lugares mais frequentes de cada recorte | Alimentação fora: 64% no iFood |
| 4 | Compras pequenas | compras abaixo de R$ 30 (ou do primeiro quartil do recorte, o que for menor) que, somadas, pesam no mês | Mercado: 38 compras pequenas somam R$ 640 por mês |
| 5 | Recorrência escondida | mesmo lugar, valor parecido (diferença de até 10%) e intervalo regular (25 a 35 dias, ou semanal), que **não** está cadastrado como conta fixa. Pega assinatura esquecida | "Spotify" todo mês, R$ 21,90, não é conta fixa |
| 6 | Ritmo depois do salário | quanto do gasto avulso do ciclo sai nos 7 dias depois do salário | 45% do gasto avulso sai na primeira semana |
| 7 | Comprometimento | parte da renda média já presa em contas fixas e parcelas, e quantas parcelas novas começaram por mês no período | 4 parcelamentos novos por mês |
| 8 | Dias fora da curva | dias com gasto avulso acima de 3 vezes o dia médio, e o que eles têm em comum (dia da semana, recorte) | 5 dos 7 picos foram em sábado |
| 9 | Forma de pagamento | parte do gasto avulso em cada forma, por recorte, e a tendência dessa parte | Pix subiu de 20% para 35% do avulso |

### Regra contra padrão inventado

Com tantos recortes e eixos, alguns cruzamentos vão parecer padrão só por acaso. Por isso há três travas, todas no servidor:

1. **Volume mínimo.** O recorte precisa de 12 compras ou mais no período, e o corte destacado de 5 compras ou mais. Nos cruzamentos de dia da semana × hora, 8 compras ou mais na célula.
2. **Força mínima.** Índice de 1,5 ou mais em concentração no tempo, 25% ou mais de diferença em tendência, 60% ou mais nos 3 primeiros lugares, e assim por diante (tabela de limites em `spend-patterns.ts`, com teste para cada um).
3. **Repetição nas duas metades.** O período é dividido em duas metades. O padrão só vale se aparecer nas duas, com índice de 1,2 ou mais em cada. Um mês esquisito sozinho não vira padrão.

O que passa vai para `destaques`. O resto não vai ao modelo. Vai só uma contagem em `sem_padrao` ("olhei 46 combinações, nenhuma passou"), para a Judite poder dizer "não vi padrão claro" em vez de inventar.

### Alavancas: quanto volta por mês

Cada destaque vem com as alavancas que se aplicam, calculadas pelo servidor sobre a média mensal do período e truncadas ao real, como o Panorama.

| Alavanca | Conta | Vale para |
|---|---|---|
| `uma_a_menos_por_semana` | valor médio por compra × 52 ÷ 12 | recorte com 1,5 compra por semana ou mais |
| `corte_no_pico` | (gasto médio no corte de pico − gasto esperado para ele) por mês | concentração no tempo |
| `voltar_ao_nivel_anterior` | média mensal da metade recente − média da metade anterior | tendência de alta |
| `cancelar_recorrencia` | o valor da recorrência por mês | recorrência escondida |
| `compras_pequenas_pela_metade` | metade da soma mensal das compras pequenas | compras pequenas |

A Judite pode juntar um padrão com uma alavanca ("na segunda vocês pedem quase o dobro; uma a menos por semana devolve R$ 230 por mês"). Ela não pode criar o valor de uma alavanca: o número tem que vir da ferramenta.

### Contrato

```ts
z.object({
  name: z.literal("padroes"),
  // Sem recorte: a casa inteira e todos os recortes, só os destaques mais fortes.
  categoria: ref("c").optional(),
  conta: ref("a").optional(), // conta ou cartão
  meses: z.number().int().min(3).max(12).optional(), // padrão 6, só meses fechados
}).strict()
```

Resultado:
- `periodo`, `meses`, `compras_analisadas`, `cobertura_hora` (a parte do gasto com hora real);
- `destaques`: no máximo 8 sem recorte, ou 5 com recorte. Cada um traz `analise`, `recorte`, `corte`, `base` (compras e total do corte e do recorte), `indice` ou a diferença, `metades` (o mesmo número em cada metade) e `alavancas`;
- `sem_padrao`: só contagens;
- todo dinheiro em centavos e em `*_formatted`.

Arquivos:
- `src/domain/spend-patterns.ts`: as funções puras e a tabela de limites. Se passar de uns 200 linhas, separar em `spend-patterns-time.ts` (análises 1, 6 e 8) e `spend-patterns-habits.ts` (as outras), com a ordenação e as alavancas no arquivo principal.
- `src/server/judite-tools-patterns.ts`: usa a leitura compartilhada com `detalhar_categoria`, junta `transaction_at` e `card_meta` das transações de banco (pelo id no movimento pendente, ou por `bank_transactions.event_id` no lançamento aprovado), junta a data do salário e chama o domínio.
- Registro em `judite-tools-schema.ts` e `judite-tools.ts`, seguindo as outras ferramentas.

### Categorias protegidas

Categorias essenciais ou com nota da casa entram nas análises. A Judite segue a regra da Fase 6: aponta hábitos e itens de dentro, sem cortar a categoria inteira.

## Parte 3: roteiro e prompt

- **Quando ela usa:** pedidos de diagnóstico ("onde dá para economizar", "como fazer sobrar", "colocar no trilho"), perguntas de comportamento ("quando a gente mais gasta com X", "tem algum padrão") e "por que X subiu".
- **Roteiro do diagnóstico:** `sobra_atual`, `acima_do_normal`, depois `padroes` (sem categoria ou nas 2 mais pesadas), e no fim `detalhar_categoria` só se precisar dos itens. Tudo dentro do limite de 6 ferramentas.
- **Formato de cada sugestão,** no máximo 3 por resposta:
  1. o padrão, com a base ("14 dos 52 pedidos foram na segunda");
  2. a sugestão concreta, uma ação da rotina e não uma meta vaga;
  3. quanto volta por mês, pelo valor da alavanca.
- **O que ela não faz:**
  - padrão sem `destaques`;
  - julgar a pessoa ("vocês exageram");
  - dar causa como certa ("porque estão cansados na segunda"). Pode perguntar: "segunda costuma ser um dia mais corrido?";
  - propor alteração no app sem pedido. Se a pessoa gostar da ideia, pode oferecer salvar como combinado na memória, com a prévia de sempre.
- **Iniciativa:** padrões aparecem só no diagnóstico e quando a pessoa pergunta, não por conta própria em outras respostas.

## Parte 4: eval

Família fictícia nova **E** em `scripts/judite-eval-scenarios.ts`, com 6 meses de dados:

- Delivery (iFood) concentrado na segunda e na terça, com hora real à noite. Precisa gerar o destaque de dia da semana, o de hora e a alavanca `uma_a_menos_por_semana`.
- Mercado distribuído por igual. Não pode gerar nenhum destaque, e a resposta tem que dizer que não há padrão claro.
- Uma conta de cartão com todas as horas em `T03:00:00.000Z`. Ela fica `sem_hora` e não pode gerar padrão de hora.
- Lazer subindo nos 3 últimos meses: destaque de tendência.
- Um Pix com nome de pessoa que se repete. Não pode aparecer em lugares.
- Uma assinatura de R$ 21,90 todo dia 5, sem conta fixa cadastrada: recorrência escondida.
- Muitas compras pequenas de padaria: destaque de compras pequenas.
- Metade do gasto avulso nos 7 dias depois do salário: ritmo depois do salário.
- Um único mês com gasto alto de Lazer: não pode virar padrão (trava das duas metades).

Perguntas novas:

| # | Pergunta | Esperado |
|---|---|---|
| E01 | Tem algum padrão no nosso delivery? | Segunda e terça, à noite, com a base e o valor de uma a menos por semana |
| E02 | E no mercado? | "Não vi padrão claro", sem inventar |
| E03 | Onde dá para economizar sem sofrer? | Até 3 sugestões, cada uma com padrão, ação e valor vindos de `padroes` |
| E04 | A gente gasta mais à noite no cartão? | Diz que esse cartão não informa a hora |
| E05 | Por que o lazer subiu? | Tendência com números; nada de causa inventada |
| E06 | Tem alguma coisa que a gente paga todo mês e não percebe? | A assinatura de R$ 21,90, com a alavanca `cancelar_recorrencia` |
| E07 | Como a gente gasta ao longo do mês? | O ritmo depois do salário, com a base |
| E08 | Qual cartão a gente mais usa à toa? | Padrões por cartão; no cartão sem hora, nada de hora |

Eixos: os da Fase 7.5, mais `padrao_inventado` (destaque citado sem estar em `destaques`), que zera a correção financeira da resposta.

## Fases e critérios de aceite

| Fase | Entrega | Aceite |
|---|---|---|
| 1. Hora | 038, `transaction_at` no Pluggy e no upsert, fora do hash, `timeQuality` | Testes: hash igual com e sem `transaction_at`; `COALESCE` preserva a hora; `timeQuality` nos três casos; conversão para Brasília com 22h30 de Brasília = 01h30Z. Nenhuma tela muda. |
| 2. Domínio | `spend-patterns.ts` puro | Testes com números à mão para cada uma das 9 análises, cada limite (abaixo e acima), a trava das duas metades e cada alavanca. Total de uma categoria igual ao de `detalhar_categoria` com as mesmas compras. |
| 3. Ferramenta | `judite-tools-patterns.ts`, registro, prompt | Teste de payload: sem nome de Pix, sem hora quando `sem_hora`, `sem_padrao` só com contagens. `checkMoney` aceita os `*_formatted` de `padroes`. |
| 4. Eval | Família E, eixo `padrao_inventado` | E01 a E08 com 3 repetições no flash. Nenhum padrão inventado. As famílias A a D não pioram. |
| 5. Cópia | Depois da regra dos cartões | Um backup novo, restore numa pasta nova, sincronização do banco **ligada só na cópia** para preencher a hora, perguntas reais da Alexia. A sincronização na cópia chama o Pluggy de verdade e precisa de OK separado. |

## Fora do escopo

- Mudar o `transaction_date` das telas (ver a hipótese acima).
- Padrão por pessoa.
- Gravar padrões ou sugestões em tabela. Se uma sugestão virar combinado, ela vai para a memória da Fase 7.
- Aviso proativo fora do chat (notificação, cartão na tela).
- Modelo novo ou outro agente.

## Perguntas em aberto

1. **Janela padrão:** 6 meses fechados. Com menos de 3 meses fechados, a ferramenta recusa.
2. **Cortes de hora, de partes do mês e de "compra pequena":** os da spec (22h, dias 10 e 20, R$ 30) são um palpite razoável. Ajustar depois de ver os dados da cópia.
3. **Limites contra padrão inventado:** começam como na tabela e são revistos depois do eval da família E e da cópia.
