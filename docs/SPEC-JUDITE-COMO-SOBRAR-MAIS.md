# Spec: Judite como copiloto — "Como sobrar mais?" (Fase 5)

Continua `SPEC-JUDITE-ENRIQUECIMENTO.md` (Fases 1–4). Decisões da pessoa em 19/11/2026:

- A conversa acontece **na Judite**, aberta a partir do Simular (o Simular segue com os vereditos rápidos e determinísticos).
- A Judite vira um **agente com ferramentas em laço** (tool calling): olha categorias → simula → compara, em vários passos.
- O contexto da casa vive em **notas que a IA lê + uma marca "protegida" na categoria** que o cálculo respeita.
- Esta sessão faz a parte determinística; a ligação na Judite (`src/server/help.ts`, `src/domain/retrieval.ts`) espera a sessão que está mexendo nesses arquivos.

## Regra de segurança (inalterada)

**A Judite nunca calcula dinheiro.** Toda cifra que ela diz vem do resultado de uma ferramenta nesta conversa. As ferramentas são funções puras já testadas (ou leituras com RLS). Escrever continua exigindo prévia + confirmação (`chat-actions.ts`). Simular nunca grava.

Verificação no servidor: depois da resposta final, todo valor em reais no texto precisa aparecer (formatado igual) em algum resultado de ferramenta da rodada, ou num fato. Valor que não bate → a resposta é trocada por uma versão sem o número e o caso fica no log de avaliação.

## O laço

```
pergunta + fatos curtos (sobra, % atual, notas da casa)
  → modelo escolhe ferramenta(s)  ──►  servidor executa (Zod na entrada, RLS, sem escrita)
  ◄── resultado compacto (centavos em texto, rótulos já legíveis)
  … até 4 rodadas …
  → resposta final em texto, citando só números das ferramentas
  → (opcional) uma ação proposta pelo fluxo de prévia já existente
```

- Limite: 4 chamadas de ferramenta por pergunta e 12 s no total; ao estourar, responde com o que tem.
- Provedores: os mesmos de `llm.ts` (Groq `gpt-oss`, DashScope Qwen, OpenAI Responses), todos com tool calling. Sem provedor pronto, a Judite local segue como hoje (sem laço).
- Privacidade: nada de nome de estabelecimento cru (`merchant`), só `label` legível; notas vão como texto da família (a pessoa escreveu para a Judite ler). Mesma confirmação de retenção (`*_ZDR_CONFIRMED` / `*_RETENTION_CONFIRMED`).

## Ferramentas (v1)

Todas só leem ou simulam. Entradas com Zod `.strict()`; referências por catálogo (`c0`, `g0`…), nunca id cru.

| Ferramenta | Entrada | Saída | Fonte |
|---|---|---|---|
| `sobra_atual` | — | média de entradas, saídas e sobra por mês, % que sobra, meses fechados (mês, sobra), meses negativos | `signals.history` / `monthSummary` (mesma do Panorama) |
| `caminhos_para_sobrar` | `alvo_pct` **ou** `alvo_cents` | ver "Cálculo dos caminhos" | `src/domain/sobra-paths.ts` |
| `historico_categoria` | `categoria` (`c0`…) | gasto de dia a dia por mês fechado, média, últimos 3 meses, se é protegida, nota | `categoryByMonth` sem contas fixas |
| `simular` | cenário (Fase 3: aporte, pausa, imprevisto, dia a dia semanal) | veredito pela sobra (`historyCheck`) + diferenças do plano | `future-simulate.ts` + `src/domain/sobra.ts` |
| `notas` | `categoria?`, `mes?` | notas da casa, da categoria e justificativas do mês | tabela `context_notes` |

Ações novas no fluxo de prévia (Fase 2), só com confirmação:
- `note_save` — guardar o que a pessoa contou ("temos 10 animais") como nota da casa ou da categoria.
- `category_protect` — marcar/desmarcar uma categoria como protegida.

## Cálculo dos caminhos (`caminhos_para_sobrar`)

Determinístico, em `src/domain/sobra-paths.ts`. Regra provisória: a pessoa disse "acima da própria média, mas ainda não tenho certeza". **Revisar com ela antes de fechar.**

- Base: sobra média e entrada média dos meses fechados (os mesmos números do Panorama).
- Só **dia a dia** entra: gasto ligado a conta fixa fica fora ("fixo é difícil de mexer"). Parcelas de compras já feitas também ficam fora.
- Categorias **protegidas** ficam fora dos cortes e voltam listadas à parte (a Judite explica por quê, usando a nota).
- Para cada categoria: média dos meses fechados e média dos últimos 3. **Folga para cortar = últimos 3 − média própria** (só quando positiva): "voltar ao normal de vocês".
- Caminho: das maiores folgas para as menores, somando até cobrir a diferença entre o alvo e a sobra atual. Cada passo diz o corte, a sobra nova e o % novo.
- Se nem tudo cobre o alvo, devolve quanto ainda falta (`falta_cents`): a Judite não inventa cortes, pergunta à pessoa onde dá.
- Limitação conhecida, para a Judite dizer: é uma estimativa a partir do passado; o que entra num mês muda muito o resultado.

## Contexto da casa

Migration nova: tabela `context_notes` (RLS da família, mesmo padrão da 033):
- `scope`: `household` | `category` | `category_month`
- `category_id` (nulo em `household`), `month` (só em `category_month`), `note` (até 500 caracteres), autor e data.
- Categoria ganha `protected boolean default false` (tabela `category_context`, uma linha por categoria).

Telas (fora da Judite):
- Aviso "passou do teto" no Simular: **"Anotar o porquê"** → nota `category_month` daquele mês. Volta a aparecer ao olhar aquele mês.
- Detalhe da categoria no Orçamento: **"Protegida"** (não entra nos cortes) + nota da categoria.
- A Judite pode propor `note_save`/`category_protect` quando a pessoa contar algo na conversa.

## Ponte Simular → Judite

No bloco "E se…" (quando fica apertado ou não cabe): botão **"Conversar com a Judite"**. Abre o chat com uma pergunta pronta e o contexto da simulação (tipo, valor, veredito) como fato `S1`, sem gravar nada. O chat precisa aceitar `?pergunta=` + o contexto; isso entra junto com a ligação do laço.

## Estado (19/11/2026)

Feito:
- `src/domain/sobra-paths.ts` (cálculo dos caminhos) e a migration 034 (`context_notes`, `category_context`), com leituras e escritas em `src/server/context-notes.ts`.
- Telas: "Anotar o porquê" nos avisos de categoria do Simular e "Não dá para cortar" + "Contexto para a Judite" no detalhe da categoria do Orçamento.
- Laço de ferramentas em `src/server/help.ts` + `src/server/judite-tools.ts` (`sobra_atual`, `caminhos_para_sobrar`, `historico_categoria`, `notas`). O laço é um protocolo JSON sobre `requestLlm`, o mesmo para os três provedores: `{"tool":{...}}`, até 3 ferramentas ou ~25 s.
- Checagem de dinheiro (`checkMoney`): valor sem fonte vira "[valor não conferido]".
- Ações `note_save` e `category_protect` no fluxo de prévia.
- Ponte Simular → Judite: um botão no "E se…" deixa a pergunta pronta no campo, via sessionStorage; quem envia é a pessoa.

Pendente:
- Rever a regra dos cortes com a pessoa, olhando os caminhos com os dados reais.
- `simular` como ferramenta do laço, com o veredito pela sobra (hoje a simulação segue o caminho da Fase 3).
- Um conjunto de perguntas fixas de avaliação, rodado contra um provedor de verdade.
- Cada ferramenta é uma chamada a mais ao provedor (até 4 por pergunta). O limite de 20 perguntas por dia conta perguntas, não chamadas.
