# Aprendizados de uma análise real de economia

Registro de uma sessão em que um analista humano com acesso às leituras da API
fez, sobre os dados reais de uma casa, o trabalho que esperamos da Judite:
achar padrões e sugerir como fazer o dinheiro sobrar nos meses seguintes.
O objetivo deste documento é guiar specs e prioridades. Ele descreve **o que**
importa e **por quê**; o **como** fica para cada spec.

Dados pessoais foram retirados de propósito. Valores aparecem só como ordem de
grandeza quando ajudam a entender o tamanho do problema.

---

## 1. A conclusão errada vem de dado sujo, não de análise fraca

A primeira leitura dos números estava errada em quase tudo que importava:

- Uma quitação de dívida de dezenas de milhares de reais estava classificada
  como **Pet** por uma regra aprendida, inflando a média da categoria.
- Transferências entre contas da própria pessoa contavam como **renda**.
  A sobra média parecia positiva e era, na verdade, perto de zero.
- Cerca de 50 Pix (dezenas de milhares no ano) estavam em "Outras despesas",
  incluindo uma compra única grande que distorcia a tendência de um mês.
- Contas fixas pagas apareciam como **atrasadas** porque o Pix não carregava o
  nome da conta fixa; o Copiloto alarmava sobre algo já resolvido.

**O que isso pede do produto:**
- Antes de concluir, a análise precisa saber **quanto do período está sem
  classificação ou com classificação suspeita**, e dizer isso. Uma resposta
  sobre dado sujo deve vir acompanhada do aviso, não de confiança.
- Valores fora da curva (um movimento muito maior que o histórico da
  categoria) merecem uma pergunta antes de entrar em média ou tendência.
- Limpar dado é parte do caminho para sugestão boa. A pessoa só lembra o que
  foi cada Pix quando alguém pergunta **com contexto**: dia, valor, conta,
  e o que aconteceu ao redor (um Pix de R$ 1 dois dias antes de um valor alto
  para a mesma pessoa é um teste de chave; um resgate de investimento no mesmo
  valor no mesmo dia mostra de onde veio o dinheiro). Com essas pistas a pessoa
  lembrou na hora; sem elas, não.
- Pix pequenos e avulsos a pessoa não vai lembrar. Não forçar classificação:
  categoria errada é pior que "Outras".

## 2. Renda não é "tudo que entrou"

O achado mais importante só apareceu quando as entradas foram separadas à mão:

- **Salário** (recorrente, data previsível).
- **Freela** que existiu e **parou**.
- **Resgate de investimento**, **seguro**, **previdência**: entradas avulsas.
- **Transferência entre contas próprias**: não é entrada.
- **Dinheiro de terceiros com destino combinado** (alguém que paga parte do
  aluguel e esse valor vai direto para uma caixinha fora do app).

Somando tudo como renda, os meses pareciam fechar. Comparando só o gasto com o
salário, havia um **déficit estrutural** mensal, coberto por entradas avulsas e
resgates. Era isso que explicava a reserva não crescer.

**O que isso pede do produto:**
- Uma leitura de "sobra estrutural": gasto recorrente contra renda recorrente.
- Saber quando uma fonte de renda **parou** e dizer que o padrão de gasto não
  acompanhou.
- Uma forma de registrar dinheiro que entra mas não é livre (já tem destino).

## 3. Padrões que importam cruzam categorias

Os padrões por categoria (dia da semana, momento do mês, ticket médio) foram
úteis, mas o mais revelador cruzou duas:

- **Metade dos deliveries aconteceu até 4 dias depois de uma compra grande no
  mercado.** Não falta comida em casa; falta energia para transformar compra em
  refeição. Sobram ao mesmo tempo desperdício e delivery.

Outros padrões que valeram:
- Um dia da semana concentrando comida fora **e** compras por impulso.
- Parcelas crescendo mês a mês, somando um peso que a pessoa não percebia.
- Juros e multas de atraso evitáveis só com débito automático e vencimento
  depois do dia do salário.
- O "fim do mês" **não** era risco: o salário cai no fim do mês. Um detector
  que trata fim do mês como aperto erra para quem recebe no dia 25.

**O que isso pede do produto:** padrões entre categorias (mercado → delivery é
o primeiro caso) e calendário de renda da pessoa como referência do "momento do
mês", não o calendário civil.

## 4. A sugestão boa é desenhada para a pessoa real

A pessoa disse que tem TDAH e chega cansada, sem energia para cozinhar. Isso
mudou a natureza das sugestões:

- **Reduzir esforço, não pedir disciplina.** Comida pronta ou congelada em vez
  de ingrediente; marmitas no freezer como "delivery de emergência"; tirar o
  app de delivery da tela inicial (atrito, não proibição).
- **Decidir antes.** O plano do dia caro da semana fica pronto na véspera.
- **Automatizar.** Débito automático elimina juros sem depender de lembrar.
- **Um valor por semana** em vez de vários tetos por categoria.
- **Proteger o que sustenta a rotina:** terapia, psiquiatra e faxina não entram
  na lista de corte, mesmo sendo valores altos. Cortá-los piora todo o resto.
- **Nunca culpar.** Semana estourada se compensa na seguinte.

Os tetos por categoria que já existiam estavam abaixo do que é fixo (teto de
Moradia menor que o aluguel). O alerta disparava todo mês e virou ruído.
Alerta que sempre dispara ensina a ignorar alerta.

**O que isso pede do produto:** um perfil da pessoa (energia, o que não cortar,
como ela prefere planejar) que oriente tom e tipo de sugestão, guardado na
memória e lido antes de sugerir.

## 5. O futuro é feito de eventos conhecidos que o app não sabe

A previsão dos próximos meses só ficou útil quando a pessoa contou o que vinha:

- 13º salário proporcional (entra em duas parcelas, valores diferentes).
- IPVA (percentual sobre a tabela FIPE do carro, em janeiro).
- Viagem com data, parcelas a pagar e o efeito na fatura do mês seguinte
  (o fechamento do cartão decide em que mês o gasto da viagem pesa).
- Semana presencial no trabalho (jantares fora garantidos).
- Aniversário, festa de fim de ano, Natal.
- Reembolso parcial de um curso, assinatura de trabalho reduzida pela metade.
- Parcelas que terminam: o alívio é real, mas só se não entrar parcela nova.

Com isso, a resposta mudou de "o déficit continua" para "dezembro fecha
positivo sem tocar no 13º se o dia a dia ficar em X por semana; fevereiro
sobra sozinho se não houver parcela nova".

**O que isso pede do produto:**
- Perguntar pelos eventos do horizonte (sazonais e pessoais) em vez de
  projetar só o histórico.
- Registrar eventos únicos previstos de forma simples (hoje se faz com uma
  conta fixa de uma ocorrência só; funciona, mas não é o caminho natural).
- Dar destino ao dinheiro extra **antes** de ele cair.

## 6. Problemas da tela Futuro vistos com dado real

Hipóteses a confirmar no código, não bugs reproduzidos:

- "A fatura fica R$ X menor" atribuído ao fim de uma parcela pequena, quando a
  queda vinha de a estimativa não incluir compras novas. A mensagem engana no
  ponto em que a pessoa decide.
- "Sem parcelas a partir de fevereiro" com parcelas que vão até setembro:
  parece limitado ao horizonte de 4 meses.
- A mesma compra parcelada aparecendo em categorias diferentes entre parcelas.
- Uma conta fixa mensal sumindo no último mês do horizonte.

## 7. O que a Judite não alcança hoje

Comparado com o que o analista fez nesta sessão:

| Precisou | Judite hoje |
|---|---|
| Gasto por categoria, padrões dentro de uma categoria, faturas e parcelas futuras, reservas | Tem |
| Cruzar categorias | Não tem |
| Separar renda por tipo e achar o déficit estrutural | Não tem |
| Corrigir classificação, ligar pagamento a conta fixa, registrar evento futuro | Não tem (só consulta) |
| Perguntar o que falta nos dados, com contexto, e guardar a resposta | Parcial (lê memória, não puxa a pergunta) |
| Perfil da pessoa orientando o tom | Parcial (só se estiver na memória) |
| Dado externo (tabela FIPE, regras do 13º) | Não tem |
| Dezenas de consultas encadeadas | Limite de 5 ferramentas por pergunta |

Prioridade sugerida, pelo ganho: renda por tipo e sobra estrutural; aviso de
dado sujo e pergunta com contexto; cruzamento mercado → delivery; perfil da
pessoa na memória.

## 8. Referência externa: "cuidar do dinheiro é mais arte que matemática"

Ideias de uma planejadora financeira (série em podcast) que combinam com o que
os dados mostraram. A versão completa, com princípios, postura da Judite,
exemplos de antes e depois, tensões e critérios de avaliação, está em
`docs/PRINCIPIOS-DECISAO-SOBRE-DINHEIRO.md`. Resumo:

- **Organizar finanças é organizar decisões sobre dinheiro, não o dinheiro.**
  Quanto menos dinheiro, mais decisões. Números são a base, mas no máximo uma
  parte pequena do trabalho.
- **A história que contamos sobre o dinheiro ganha da conta.** O mesmo valor
  parece diferente conforme a origem (juntado aos poucos é intocável; recebido
  de uma vez vira lista de compras; vale-refeição "parece de graça").
- **Usar isso a favor, não lutar contra.** Desenhar de propósito as histórias
  que levam a boas decisões.
- **O eu do futuro é um estranho.** Reserva abstrata perde para o delivery de
  hoje. Tornar o futuro concreto ("isso paga a pousada", "isso paga a luz da
  velhice") muda a decisão.
- **O ciclo susto → promessa de disciplina → cansaço → recaída** é o padrão
  que falha. Saber o que fazer não leva a fazer; só aumenta a culpa e afasta
  a pessoa do tema.

**Como isso orienta o produto:**
- A Judite fala da **próxima decisão**, não só do saldo.
- Poucos números por resposta, sempre com a história e a ação.
- Reserva mostra **o que o dinheiro vai pagar**, não só barra de progresso.
- Dinheiro extra ganha nome e destino antes de cair.
- Nenhuma mensagem em tom de bronca; desvio se compensa adiante.

## 9. Avaliação (benchmark)

O benchmark usa famílias fictícias. Uma família nova deveria reproduzir as
lacunas acima, não o que a Judite já faz bem:

- Salário recorrente no dia 25 mais freela que parou e resgates de
  investimento, com déficit estrutural escondido no total.
- Compra grande no mercado seguida de delivery em poucos dias.
- Parcelas crescendo; juros de atraso evitáveis.
- Transferências entre contas próprias que não são renda.
- Um outlier mal classificado.
- Perfil na memória dizendo o que não cortar.

Uma boa resposta aponta o déficit em relação ao salário, não trata resgate como
renda, não trata o fim do mês como risco, avisa sobre o dado suspeito e não
sugere cortar o que o perfil protege.
