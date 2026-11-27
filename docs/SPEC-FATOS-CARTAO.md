# SPEC: fatos de cartão e conta a partir do banco

Contrato aprovado em 2026-11-20. Origem: auditoria transversal das transações de
cartão. Vale para todas as fases abaixo. Nada de código novo antes de a fase
anterior estar verde e conferida.

## Por que existe

Toda a vida financeira entra pelo Pluggy. Hoje o banco só vira fato
(`economic_events`) quando a pessoa aprova uma linha. Para cartão, transferência e
pagamento de fatura isso é sempre manual, e só linhas postadas podem ser
aprovadas. Para viver sem fatos, cada tela ganhou seu próprio contorno:
`readPendingCardPurchases`, `readAutoCountedChecking`, o subselect de `card_meta`
em `card-competence.ts`, `estimateBills`, quatro regras de elegibilidade e o ciclo
calculado na leitura. Resultado: duas telas dão respostas incompatíveis para a
mesma realidade (auditoria: casos A, B e C).

## Princípios

1. `bank_transactions` é o espelho cru. O app nunca altera o que o banco disse.
2. `economic_events` é a versão dos fatos do app. Cada transação lida vira um
   evento automaticamente.
3. Compra de cartão é fato confirmado desde a leitura, postada ou não. O que fica
   pendente é o pagamento da fatura.
4. Tudo nasce aprovado. A pessoa rejeita, cancela ou ajusta. Nunca precisa aprovar.
5. Toda ação automática pode ser corrigida depois.

## Criação do evento (na sincronização)

| Situação | Evento |
|---|---|
| Transação nova, postada ou não | Nasce na hora, com categoria de `resolveCategory` |
| Valor ou data muda no banco | O evento acompanha e registra que mudou |
| Some do banco | O evento fica cancelado e sinalizado. Não é apagado |
| Ignorada antes pela pessoa | Continua ignorada, sem evento |

## Classificação do tipo

| O app tem certeza? | Resultado |
|---|---|
| Pagamento de fatura reconhecido (texto, ou par de mesmo valor e data nas duas contas) | Neutro (`card_payment`), fora dos gastos |
| Transferência entre contas próprias reconhecida | Neutro (`transfer`) |
| Compra de cartão | `card_purchase`. Estorno diminui o gasto |
| Qualquer outra saída sem reconhecimento | Despesa, visível, sinalizada como classificada automaticamente |
| Só um lado do par chegou | Nasce com o que se sabe. Quando o outro lado chega, o app liga os dois |

## Competência e vencimento (gravados uma vez)

- Cada evento de cartão grava o vencimento da fatura em `due_date` e a origem da
  decisão em `competence_source` (`bill`, `declared`, `cycle`,
  `installment_cycle`, `unknown`), os mesmos valores de `CompetenceSource` em
  `src/domain/card-competence.ts`.
- Ordem: fatura do banco (`bill_id`), vencimento declarado, ciclo, mês da compra.
  Cartão sem fechamento conta no mês da compra (`unknown`, sinalizado como estimado).
- Regravada quando o banco informa um `bill_id` novo ou a pessoa muda o ciclo.
- `card_cycles` e `card_cycle_versions` ficam como configuração e deixam de ser
  consultados em tempo de leitura.

## O que a pessoa pode ajustar

| Ação | Efeito |
|---|---|
| Mudar categoria ou nome | Já existe |
| Mudar o tipo (despesa vira pagamento de fatura e o inverso) | Novo. Refaz as linhas de `ledger_entries` do evento na mesma transação. A fase 4 prova que o saldo fica correto |
| Cancelar | Novo. O evento sai dos cálculos e continua visível como cancelado |
| Restaurar um cancelado | Novo |
| Corrigir o vínculo de um par | Novo |

## Carga do passado (suposição a confirmar com a pessoa)

- Transações pendentes hoje viram eventos numa execução única e idempotente.
- Eventos já aprovados não mudam. Ignoradas continuam ignoradas.
- Antes: `npm run backup` e reinício. Teste de equivalência por mês: gasto, saldo e
  fatura antes e depois.

## O que sai (um leitor por vez, só depois da equivalência)

`readPendingCardPurchases`, `readAutoCountedChecking`, o subselect de `card_meta` em
`card-competence.ts`, `estimateBills` e as quatro versões de elegibilidade.

## Fases

| Fase | Entrega | Estado |
|---|---|---|
| 1 | Migrations 037 e 039: `cancelled_at`, `cancel_reason`, `competence_source` e `purpose_note` (para que serviu o gasto, opcional, sem tela ainda) em `economic_events` | pronta |
| 2 | Criação automática do evento na sincronização, só compra de cartão (`src/server/bank-card-events.ts`, migration 040 `auto_recorded`). O evento acompanha o banco e é cancelado quando a compra some. Estorno, pagamento de fatura e linhas ambíguas seguem pendentes | pronta |
| 3 | Estorno vira `refund` ligado à compra de origem (mesmo cartão, até 180 dias, mesmo comerciante; empate fica pendente). Pagamento de fatura e transferência própria, quando a análise acha um par único e mútuo, viram um evento com as duas pontas (`src/server/bank-pair-events.ts`). Ponta sem par fica pendente e neutra. Evento automático que muda de sinal ou desfaz o par é cancelado com motivo. Correção na análise: evento já ligado à mesma conta do banco não é "histórico" de outra linha dessa conta | pronta |
| 4 | Servidor e rotas: `events/cancel`, `events/restore` (recusado enquanto o banco não traz o movimento) e `events/kind` (`src/server/event-cancel.ts`, `src/server/event-kind.ts`). Mudar o tipo reescreve as duas linhas do razão no lugar, sem mudar o saldo de nenhuma conta. Desfazer um par dá evento próprio à ponta da conta corrente, e a ponta do cartão volta a pendente. Avulso que vira par pode ligar a outra ponta pendente. Tela: opção A (menu "⋯" com Mudar tipo, Remover e Voltar a contar; diálogo `app/movements/change-kind-dialog.tsx`; regras em `src/domain/movement-kind.ts`). O total do Mês ignora o evento removido | pronta |
| 5 | 5a pronta: `backfillBankEvents` (`src/server/bank-card-events.ts`) roda as regras das fases 2 e 3 sobre o que já está guardado, a cada `banks/read-due`, sem chamar o banco e com a mesma trava da leitura. O teste `tests-js/bank-events-backfill.test.ts` mostra os mesmos números de set a dez. O estorno desempata pela compra com mais palavras em comum. 5b pendente: gastos e entradas simples da conta corrente viram evento (afeta renda prevista, reservas, contas fixas e agendados) | 5a pronta |
| 6 | Leitores passam a ler eventos e os contornos saem um a um | pendente |
| 7 | Valor único da fatura (`billRemaining`) e "Marcar como paga" | pendente |

Cada fase termina com tsc, eslint (`npm run lint`), testes e parada para conferência.

## Decisões abertas

- Evento cancelado fica fora de todos os cálculos? Recomendação: sim.
- Fatura cuja leitura falha fica com a soma dos eventos de cartão. O caso 1 da
  auditoria passa a ser trivial, porque a compra é um evento.
- Auditoria: ainda não classificado se a estimativa de fatura deve descontar
  estorno. Pelo contrato, desconta (estorno diminui a fatura prevista).
