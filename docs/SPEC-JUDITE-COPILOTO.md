# Spec: Judite como copiloto real (Fase 6)

Continua `SPEC-JUDITE-COMO-SOBRAR-MAIS.md` (Fase 5). Decisões da Alexia em 19/11/2026, depois do `eval:judite` com 4 modelos:

- Modelo padrão: `qwen3.8-flash` (4 de 5 perguntas com a ferramenta certa, nenhum valor sem conferência, não sugeriu cortar Pet).
- A Judite passa a enxergar **todas as movimentações**, não só agregados.
- Privacidade **(b)**: vai o nome legível do lançamento, nunca o nome de uma pessoa (Pix, TED, transferência).
- "Onde dá para cortar?" ganha uma ferramenta própria, sem alvo **(a)**.
- O laço vai de 3 para **6 ferramentas** por pergunta.

## Por que isso existe

Hoje a Judite só responde bem o que cabe nas 4 ferramentas da Fase 5. No eval:

- "Onde dá para cortar?" não mostrou o Delivery, que subiu de R$ 350 para R$ 900. O motivo é que `caminhos_para_sobrar` busca um alvo (`if (acc >= targetKept) break` em `src/domain/sobra-paths.ts`). Sem alvo na pergunta, o modelo inventa um. Lazer (R$ 300) já bate esse alvo, e a ferramenta para antes de chegar ao Delivery (R$ 275).
- Perguntas como "quanto gastei no iFood", "o que mudou de setembro para outubro" e "o que ainda falta pagar este mês" não têm ferramenta que responda.

O casal quer um copiloto: alguém que olha os dados, decide o que mais precisa ver e responde com os números do aplicativo. A regra de segurança não muda: **a Judite nunca calcula dinheiro**.

## Regras que não mudam

- Toda ferramenta só lê. Escrever continua exigindo prévia e confirmação (`chat-actions.ts`).
- Todo valor em reais na resposta passa por `checkMoney`. Valor que não veio de uma fonte da rodada vira "[valor não conferido]".
- O dinheiro é calculado por código já usado nas telas. Nenhuma ferramenta tem conta própria quando já existe uma leitura que faz essa conta.
- A mesma métrica precisa dar o mesmo número na ferramenta e na tela que mostra essa métrica.

## Privacidade: nome do lançamento enviado ao provedor

Função pura nova `promptLabel(row)` em `src/domain/movements.ts`, testada:

| Caso | O que vai | Exemplo |
|---|---|---|
| Tem apelido (`display_name`) | o apelido | "Ração dos gatos" |
| Pix, TED, DOC ou transferência (pelo `kind` `transfer`, ou pela descrição casando `/\b(pix\|ted\|doc\|transf)/i`) | "Pix enviado", "Pix recebido", "Transferência enviada" ou "Transferência recebida", sem o nome | "Pix enviado" |
| Resto | `readable(description)` sem números longos (CPF, CNPJ, cartão: sequências de 6 ou mais dígitos viram "…") | "Ifood \*Restaurante" |

- A conta vai pelo nome que a casa deu (ex.: "Corrente"), como já acontece no catálogo.
- `original_description`, `sources`, `bank_id` e `locator` nunca vão.
- Teste de vazamento: um Pix com nome de pessoa e um CPF na descrição não podem aparecer no payload enviado ao provedor.

## O laço

- `MAX_TOOL_CALLS` passa de 3 para 6, e o teto de tempo de 25 s para 40 s (`src/server/help.ts`).
- O `TOOLS_PROMPT` ganha um roteiro curto:
  - "onde cortar" → `acima_do_normal`
  - "sobrar X%" → `caminhos_para_sobrar`
  - "quanto gastei em/no…" → `buscar_movimentos`
  - "o que mudou" → `comparar_meses`
  - "este mês" → `mes_atual`
- Resultado grande é cortado no servidor: no máximo 100 linhas por ferramenta, com `total_linhas` e `cortado: true`. A Judite diz que mostrou só parte e oferece filtrar.

## Ferramentas novas

Todas em `src/server/judite-tools.ts` (separar em `judite-tools-*.ts` se o arquivo passar de cerca de 200 linhas), com Zod `.strict()` e saída por `withFormattedMoney`.

| Ferramenta | Entrada | Saída | Reaproveita |
|---|---|---|---|
| `acima_do_normal` | — | todas as categorias de dia a dia acima do normal, ordenadas pelo excesso: `normal_cents`, `ultimos_3_meses_cents`, `excesso_cents`; protegidas em `protegidas_acima`; sobra média atual | `sobraPaths` com uma saída sem o corte por alvo (função irmã na mesma fonte, sem duplicar o cálculo de médias) |
| `buscar_movimentos` | `texto?`, `categoria?` (`c0`), `conta?`, `etiqueta?`, `tipo?` (`income\|expense\|transfer\|card\|fixed`), `de?`/`ate?` (`YYYY-MM-DD`, até 12 meses; padrão: mês atual), `limite?` (até 100) | linhas `{data, nome: promptLabel, conta, categoria, etiqueta, valor_cents, fixa, agendada}` + `totais` (entrada, saída) do conjunto inteiro, não só das linhas mostradas | `visibleMovements` e `movementTotals` (`src/domain/movements.ts`), a mesma regra da tela Movimentos. É preciso uma leitura de repositório com intervalo de datas: hoje a de `readState` é presa a um mês (`src/server/state.ts:183`) |
| `maiores_gastos` | `de?`/`ate?`, `n?` (até 20), `agrupar?` (`lancamento\|nome`) | maiores saídas, ou soma por `promptLabel` | `buscar_movimentos` |
| `comparar_meses` | `mes_a`, `mes_b` | por categoria: valor em cada mês e a diferença, ordenado pela maior variação | `readCategorySpend` (`src/server/insights.ts`) |
| `mes_atual` | — | o que já entrou, o que saiu, o que falta pagar e a folga até o fim do mês | `readProjectionMonth` (`src/server/projection.ts`), o mesmo número do Copiloto |
| `contas_fixas` | `mes?` | cada conta fixa: valor, vencimento e se está paga, pendente ou atrasada | `readFixedOverview` (`src/server/recurrence-overview.ts`) |
| `cartoes` | `mes?` | por cartão: fatura do mês, próximas faturas e parcelas que terminam | `readCards` e `readCardProjection` (`src/server/cards.ts`) |
| `reservas` | — | objetivos: guardado, alvo, prazo e ritmo | `readReserves` (`src/server/reserve-goal.ts`) |
| `simular` | o mesmo `scenarioIntent` de hoje | o veredito em texto | `simulateScenario` (`src/server/future-simulate.ts`). Hoje só entra como `action`; vira também ferramenta para a Judite poder comparar dois cenários antes de responder |

`caminhos_para_sobrar` continua igual e serve quando há alvo.

## Fases

Cada fase fecha com tsc, `npm run lint`, os testes dela e `npm run eval:judite -- qwen3.8-flash`.

1. **Delivery e laço.** `acima_do_normal`, `MAX_TOOL_CALLS = 6`, 40 s e roteiro no prompt. Eval: "Onde dá para cortar?" cita Delivery e Lazer e não sugere cortar Pet.
2. **Movimentações.** `promptLabel` + teste de vazamento, a leitura com intervalo de datas, `buscar_movimentos` e `maiores_gastos`. Eval: novas perguntas "Quanto gastamos com Delivery nos últimos 3 meses?" e "Quais foram os maiores gastos de outubro?". Os totais precisam bater com a tela Movimentos para o mesmo filtro.
3. **Visão do mês.** `comparar_meses`, `mes_atual`, `contas_fixas` e `cartoes`. Eval: "O que mudou de setembro para outubro?" e "O que ainda falta pagar este mês?".
4. **Planejar.** `reservas` e `simular` como ferramenta. Eval: "Dá para guardar R$ 500 por mês para a viagem?".

## Critérios de aceite

- Toda ferramenta tem teste com banco em memória, no padrão de `tests-js/`, e um caso de entrada inválida recusada pelo Zod.
- Nenhuma ferramenta grava. Teste: contar as linhas de `economic_events` e `ledger_entries` antes e depois.
- `buscar_movimentos` dá os mesmos `totais` que `movementTotals(visibleMovements(...))` da tela para o mesmo filtro e mês.
- `mes_atual` dá a mesma folga que `readProjectionMonth` mostra no Copiloto.
- Teste de vazamento da privacidade passa.
- O eval da fase acerta a ferramenta em todas as perguntas novas, com 0 "[valor não conferido]".

## Fora desta spec

- A mensagem de fallback "Informe o nome, valor, conta e data da alteração" quando o JSON falha (`src/server/help.ts:340`).
- O arredondamento R$ 908,33 contra R$ 908,34.
- Os critérios do eval para "Quanto sobra" e para a coluna "ação".

Os três ficam anotados para depois.

## Implementado (19/11/2026)

- Ferramentas em `src/server/judite-tools-schema.ts` (contrato e prompt), `judite-tools.ts` (despacho e `checkMoney`), `judite-tools-sobra.ts`, `judite-tools-movements.ts` e `judite-tools-month.ts`.
- `aboveUsual` em `src/domain/sobra-paths.ts` divide o cálculo de médias com `sobraPaths`.
- `movementRows` e `promptLabel` em `src/domain/movements.ts`. A tela Movimentos passou a usar `movementRows`, sem mudança de comportamento. `readable` mudou para `src/domain/format.ts`.
- `promptLabel` usa `display_name` (o apelido de fato), não o `name` do evento, que cai na descrição quando não há apelido.
- `buscar_movimentos` lê o `readState` de cada mês do período, a mesma fonte da tela, em vez de uma consulta nova por intervalo.
- Desvios: `cartoes` mostra só as faturas por mês, sem as parcelas que terminam (essas vêm do Futuro e do `simular`). `reservas` usa `listGoals`, porque `readReserves` pode criar a primeira reserva.
- Eval com `qwen3.8-flash` (10 perguntas): ferramenta certa em 7, 0 "[valor não conferido]", Delivery e Lazer citados no "onde cortar". As 3 marcadas como erradas: "quanto sobra" e "Delivery nos últimos 3 meses" foram respondidas certo pelos fatos base, sem ferramenta, e "guardar R$ 500" caiu no fallback de JSON inválido.
