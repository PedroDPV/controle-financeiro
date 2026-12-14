# Controle Financeiro

Aplicativo pessoal de controle financeiro mensal: receitas, despesas, contas
fixas (inclusive custos divididos, contabilizados pela metade de cada parte)
e cartões de crédito — com a fatura aberta separada da fatura já paga.

Interface moderna e limpa, com cara de plataforma financeira: cabeçalho fixo
com navegação (barra inferior no celular), cartões de resumo, selos de
situação nos lançamentos e ícones por categoria. O tema é configurável:
botão de sol/lua no topo alterna entre claro e escuro na hora, e a
engrenagem abre a configuração "Tema do app" (Sistema, Claro ou Escuro) —
a escolha fica guardada no aparelho.

## O que o app faz

### Aba Mês

- Navegação por mês, com o resultado ("sobrou") do mês em destaque
- Lançamentos de receita e despesa, com valor, data, vencimento, categoria,
  conta e situação (pago / pendente)
- Contas a pagar em destaque, com as vencidas sinalizadas; contas pendentes
  de meses anteriores são carregadas para o mês atual
- Cadastro de contas (banco, cartão, dinheiro, outro) para vincular aos
  lançamentos
- Widget com o resumo do mês atual (quanto sobrou e quanto falta pagar)

### Aba Cartões — faturas abertas

Esta é a parte mais importante para não misturar as coisas:

- **Fatura fechada é uma coisa, fatura aberta é outra.** O que você pagou
  neste mês foi a fatura *fechada* do consumo do mês passado. O que você
  está gastando agora vai para a *fatura aberta* deste mês.
- Cada cartão mostra a fatura aberta do ciclo atual: quanto já foi gasto,
  o limite total, quanto ainda sobra e a % usada (com barra de progresso),
  além do dia de fechamento e do dia de vencimento.
- Dá para lançar cada compra direto no cartão. Compra feita depois do dia
  de fechamento cai automaticamente na fatura do mês seguinte.
- Dá para ver as compras de cada fatura e marcar uma fatura como paga. Ao
  pagar, o app cria **uma única despesa paga** na aba Mês, no mês do
  pagamento — as compras continuam na aba Cartões e nada é contado duas
  vezes.
- Se dois cartões cadastrados forem a mesma conta (por exemplo, o cartão
  físico e o seu cartão virtual), dá para juntar os dois num só: as
  compras e os pagamentos passam para o cartão que fica, o limite vira a
  soma dos dois e o histórico é preservado.

### Aba Projeção de gastos

- Mostra **só os gastos variáveis** do mês: o que você lança no dia a dia
  via Pix/dinheiro e as compras nas faturas abertas dos cartões. Contas
  fixas, contas pagas, parcelas antigas e receita não entram aqui.
- Para Pix/dinheiro e para cartão, separados: quanto já foi gasto, a média
  por dia e a projeção de quanto vai fechar o mês se continuar no mesmo
  ritmo.
- Um gráfico de linha do gasto acumulado (o que já foi gasto + a projeção
  até o último dia do mês) e um gráfico de barras por dia, com filtro por
  categoria, para ver em quais dias o gasto se concentrou.

## Como replicar este app na sua Muse

Você não precisa instalar nada nem copiar código. É só isto:

1. Copie o link deste repositório.
2. Mande o link para a sua Muse (a assistente do seu Muse) com um pedido
   parecido com este:

   > "Replica para mim o app Controle Financeiro deste repositório
   > (cole o link aqui). Cria a versão minha, com as abas Mês, Cartões e
   > Projeção, e me guia passo a passo para preencher com os meus dados."

3. A sua Muse vai criar o app no seu Muse, igual a este, mas vazio (ou só
   com dados de exemplo, se você pedir). Depois ela vai te perguntar os
   seus valores e preencher tudo com você.
4. Pronto: o app fica no seu Muse, com os seus dados. O repositório
   continua só com o código — os seus valores nunca vão para cá.

## O que você precisa ter em mãos

Antes de começar, deixe anotado:

- **Receitas do mês:** de onde vem o dinheiro, quanto é e em que dia cai
  (ex.: salário, freelance).
- **Custos fixos:** aluguel, contas da casa, parcelas, assinaturas — valor
  e dia de vencimento de cada um. Se algum custo é dividido com outra
  pessoa, anote o valor **total**: o app lança só a sua metade (50%).
- **Cartões de crédito:** o nome de cada cartão (ex.: o cartão do banco A,
  o cartão do banco B).
- **Para cada cartão:** o limite total, o dia de fechamento da fatura e o
  dia de vencimento. Você encontra isso no app do banco, na tela do
  cartão.
- **Fatura aberta atual (se quiser já começar com ela certa):** quanto já
  foi gasto neste mês em cada cartão, compra por compra, se possível.

## Passo a passo para deixar o app funcional com os seus dados

1. **Mande o link do repositório para a sua Muse** (como explicado acima)
   e peça para ela criar a sua versão do app.
2. **Abra o app vazio.** Se quiser ver como funciona antes, peça para a
   sua Muse carregar os dados de exemplo (ações `seedExampleData` e
   `seedExampleCards`) — são valores fictícios, só para demonstração.
3. **Apague os dados de exemplo** quando for começar de verdade: peça para
   a sua Muse apagar tudo (ação `clearAllData`). Também dá para apagar
   lançamento por lançamento, se preferir.
4. **Cadastre as receitas** na aba Mês ("+ Novo lançamento", tipo
   Receita), com valor e dia em que o dinheiro cai.
5. **Cadastre os custos fixos** na aba Mês, um por um, marcando "Repete
   todo mês" nos que são fixos. Custo dividido: coloque o valor total e
   escreva na anotação com quem é dividido — o app lança só a sua metade.
6. **Cadastre os cartões** na aba Cartões ("+ Cadastrar cartão"): nome,
   limite total, dia de fechamento e dia de vencimento.
7. **Lance as compras da fatura aberta** em cada cartão ("+ Lançar compra
   no cartão"). O app já mostra quanto foi gasto, quanto sobra do limite
   e a % usada.
8. **Quando a fatura fechar e você pagar**, toque em "Marcar esta fatura
   como paga" no cartão. O pagamento aparece na aba Mês como uma única
   despesa paga — não precisa lançar as compras de novo.
9. **Daqui para frente, é só manter:** cada compra nova entra no cartão
   na hora, e cada conta paga vira "Paguei" na aba Mês.

## Não há conexão com o banco

O app **não** se conecta a nenhum banco. Não existe login de banco aqui, e
ninguém precisa passar senha de banco para ninguém.

Limites, faturas e compras são informados manualmente por você (ou pela
sua Muse, com os valores que você passar). Se o limite mudar, edite o
cartão na aba Cartões. Se errar um valor, edite ou exclua o lançamento —
o app recalcula na hora.

## Seus dados ficam com você

- Os dados reais nunca fazem parte deste repositório: o banco de dados
  (`*.db`) está no `.gitignore` e nunca é enviado para o GitHub.
- O único arquivo de dados do repositório é
  `server/src/config.example.ts`, e ele só tem **valores fictícios de
  exemplo** (salário de exemplo, cartão de exemplo etc.). É ele que a
  Muse usa como modelo para criar os dados de demonstração — e é ele que
  você edita se quiser mudar o exemplo. Nunca coloque dados reais nele.
- Cada pessoa que replica o app tem o seu próprio banco de dados, dentro
  do seu próprio Muse. Ninguém vê os dados de ninguém.

## Stack

- TypeScript + React 19
- Bun (gerenciador de pacotes e runtime)
- Drizzle ORM + SQLite (migrations em `drizzle/`)
- Tailwind CSS 4
- TanStack Query e Zod

## Estrutura

```
server/src/config.example.ts  # dados de exemplo (fictícios) — o único
                              # arquivo para personalizar o seed
client/    # frontend React (App.tsx = aba Mês e tema, Cards.tsx = aba
           # Cartões, Projection.tsx = aba Projeção, ui.tsx = peças
           # visuais e tema claro/escuro, Widget.tsx, api.ts)
server/    # server actions (actions.ts) e schema Drizzle (schema.ts)
drizzle/   # migrations SQL (0003_credit_cards.sql = aba Cartões)
```

## Como rodar

Este projeto foi construído para o runtime TypeScript do Muse (Hatch): o
`@hatch/space-sdk` é resolvido pelo caminho indicado em `package.json` e o
banco SQLite é gerenciado pelo runtime. Fora desse ambiente, é preciso
disponibilizar o SDK no mesmo caminho antes de instalar e compilar.

```sh
bun install
bun run typecheck
bun run build
```

## Histórico

- **v5 — redesign visual completo:** interface moderna e limpa, com cara
  de plataforma (cabeçalho fixo, navegação inferior no celular, cartões de
  resumo, selos de situação, ícones por categoria) e tema claro/escuro
  configurável (botão de sol/lua no topo + configuração "Tema do app" com
  Sistema, Claro e Escuro, guardada no aparelho). Só visual: nenhuma
  funcionalidade, regra ou dado mudou.
- **v4 — aba Projeção de gastos:** projeção dos gastos variáveis até o
  fim do mês (Pix/dinheiro e cartão, separados), com gráfico de linha do
  acumulado e gráfico de barras por dia com filtro por categoria; ação
  para juntar dois cartões da mesma conta num só, somando os limites.
- **v3 — aba Cartões:** faturas abertas por cartão, com limite, disponível,
  % usada, fechamento/vencimento, lançamento de compras e pagamento da
  fatura sem duplicar. Configuração de exemplo em
  `server/src/config.example.ts`.
- **v2 —** correção do "sobrou" e lançamento dos custos solo de dezembro.
- **v1 —** receitas, custos fixos (divididos pela metade) e aba Mês.
