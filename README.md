# Controle Financeiro

Aplicativo pessoal de controle financeiro mensal: receitas, despesas, contas
fixas (inclusive custos divididos, contabilizados pela metade de cada parte) e
acompanhamento do que já foi pago e do que ainda falta pagar.

## O que faz

- Navegação por mês, com o resultado ("sobrou") do mês em destaque
- Lançamentos de receita e despesa, com valor, data, vencimento, categoria,
  conta e situação (pago / pendente)
- Contas a pagar em destaque, com as vencidas sinalizadas; contas pendentes de
  meses anteriores são carregadas para o mês atual
- Cadastro de contas (banco, cartão, dinheiro, outro) para vincular aos
  lançamentos
- Widget com o resumo do mês atual (quanto sobrou e quanto falta pagar)
- Ação de seed (`seedExampleData`) que insere valores de exemplo claramente
  fictícios quando o app está vazio, só para demonstração

## Stack

- TypeScript + React 19
- Bun (gerenciador de pacotes e runtime)
- Drizzle ORM + SQLite (migrations em `drizzle/`)
- Tailwind CSS 4
- TanStack Query e Zod

## Estrutura

```
client/    # frontend React (App.tsx, Widget.tsx, api.ts)
server/    # server actions (actions.ts) e schema Drizzle (schema.ts)
drizzle/   # migrations SQL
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

Os dados reais nunca fazem parte deste repositório: o banco de dados
(`*.db`) está no `.gitignore` e a ação de seed usa apenas valores fictícios.
