// config.example.ts — O ÚNICO arquivo para personalizar os dados de exemplo.
//
// Como usar:
// 1. Copie este repositório e mande o link para a sua Muse.
// 2. Diga a ela os SEUS valores (receitas, custos fixos, cartões, limites,
//    dia de fechamento e vencimento) — ela preenche o app com eles.
// 3. Ou edite os valores abaixo (são TODOS FICTÍCIOS, só para demonstração)
//    e peça para a Muse usar este arquivo como seed.
//
// NUNCA coloque aqui dados reais de ninguém: este arquivo vai para o
// repositório público. Os dados reais ficam só dentro do app de cada pessoa,
// no banco local dela (que está no .gitignore e nunca é enviado).
//
// Valores em centavos: R$ 5.000,00 = 500_000. Dia do mês: 1 a 31.
// "split" = custo dividido: o app lança só a sua metade (50%).

export type ExampleIncome = {
  description: string;
  /** Valor em centavos. */
  amountCents: number;
  /** Dia do mês em que cai (ex.: 5). */
  day: number;
  recurring: boolean;
};

export type ExampleFixedCost = {
  description: string;
  /** Valor em centavos — para custo dividido, o TOTAL; o app lança a metade. */
  amountCents: number;
  day: number;
  /** true = custo dividido com outra pessoa (lança só 50%). */
  split: boolean;
  category: string;
  recurring: boolean;
};

export type ExampleCreditCard = {
  name: string;
  /** Limite total em centavos. 0 = sem limite definido ainda. */
  limitCents: number;
  /** Dia de fechamento da fatura (1–31) ou null se não souber. */
  closingDay: number | null;
  /** Dia de vencimento da fatura (1–31) ou null se não souber. */
  dueDay: number | null;
};

export type ExampleCardPurchase = {
  /** Nome do cartão, igual a um dos nomes em `creditCards`. */
  cardName: string;
  description: string;
  /** Valor em centavos. */
  amountCents: number;
  category: string;
};

export const EXAMPLE_CONFIG = {
  incomes: [
    { description: "Salário (exemplo)", amountCents: 500_000, day: 5, recurring: true },
    { description: "Freelance (exemplo)", amountCents: 200_000, day: 5, recurring: true },
  ] as ExampleIncome[],
  fixedCosts: [
    { description: "Aluguel — sua metade", amountCents: 75_000, day: 5, split: true, category: "Casa — dividido", recurring: true },
    { description: "Internet — sua metade", amountCents: 15_000, day: 5, split: true, category: "Casa — dividido", recurring: true },
    { description: "Luz — sua metade", amountCents: 10_000, day: 5, split: true, category: "Casa — dividido", recurring: true },
    { description: "Parcela do carro (exemplo)", amountCents: 45_000, day: 5, split: false, category: "Transporte", recurring: true },
    { description: "Plano de saúde (exemplo)", amountCents: 30_000, day: 5, split: false, category: "Saúde", recurring: false },
    { description: "Curso online (exemplo)", amountCents: 25_000, day: 5, split: false, category: "Educação", recurring: false },
  ] as ExampleFixedCost[],
  creditCards: [
    { name: "Cartão Exemplo 1", limitCents: 200_000, closingDay: 25, dueDay: 10 },
    { name: "Cartão Exemplo 2", limitCents: 100_000, closingDay: 20, dueDay: 5 },
  ] as ExampleCreditCard[],
  cardPurchases: [
    { cardName: "Cartão Exemplo 1", description: "Mercado (exemplo)", amountCents: 15_000, category: "Mercado" },
    { cardName: "Cartão Exemplo 1", description: "Combustível (exemplo)", amountCents: 10_000, category: "Transporte" },
    { cardName: "Cartão Exemplo 2", description: "Assinatura de streaming (exemplo)", amountCents: 3_500, category: "Lazer" },
  ] as ExampleCardPurchase[],
};
