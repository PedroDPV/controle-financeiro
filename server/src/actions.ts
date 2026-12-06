// Actions for Controle Financeiro — a personal finance tracker.
//
// Data model: accounts (bank accounts/cards) and transactions
// (receitas and despesas) with a pago/pendente status. Amounts are integer
// cents. All copy and validation messages are in pt-BR.

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { asc, desc, eq, sql } from "drizzle-orm";
import * as schema from "./schema";

const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const monthRe = /^\d{4}-\d{2}$/;

const accountShape = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(["banco", "cartao", "dinheiro", "outro"]),
});

const transactionShape = z.object({
  id: z.number(),
  account_id: z.number().nullable(),
  account_name: z.string().nullable(),
  kind: z.enum(["receita", "despesa"]),
  description: z.string(),
  amount_cents: z.number(),
  date: z.string(),
  due_date: z.string().nullable(),
  status: z.enum(["pago", "pendente"]),
  category: z.string(),
  notes: z.string().nullable(),
  recurring: z.boolean(),
});

type TransactionRow = typeof schema.transactions.$inferSelect;

function toTransaction(
  row: TransactionRow,
  accountName: string | null,
): z.infer<typeof transactionShape> {
  return {
    id: row.id,
    account_id: row.accountId,
    account_name: accountName,
    kind: row.kind,
    description: row.description,
    amount_cents: row.amountCents,
    date: row.date,
    due_date: row.dueDate,
    status: row.status,
    category: row.category,
    notes: row.notes,
    recurring: row.recurring === 1,
  };
}

const transactionInput = {
  kind: z.enum(["receita", "despesa"]),
  description: z
    .string()
    .trim()
    .min(1, "Escreva o que é o lançamento (ex.: Aluguel).")
    .max(120),
  amount_cents: z
    .number()
    .int("O valor precisa ser um número inteiro de centavos.")
    .positive("O valor precisa ser maior que zero.")
    .max(999_999_999_99),
  date: z.string().regex(dateRe, "Data inválida."),
  due_date: z.string().regex(dateRe, "Data de vencimento inválida.").nullable().optional(),
  status: z.enum(["pago", "pendente"]),
  category: z.string().trim().min(1).max(60).default("Outros"),
  account_id: z.number().int().positive().nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  recurring: z.boolean().default(false),
};

const okResponse = z.object({ ok: z.literal(true) });

export const Actions = {
  listAccounts: defineAction({
    description: "Lists the registered accounts (banks, cards, cash).",
    request: z.object({}),
    response: z.object({ accounts: z.array(accountShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.accounts)
        .orderBy(asc(schema.accounts.id));
      return {
        accounts: rows.map((r) => ({ id: r.id, name: r.name, kind: r.kind })),
      };
    },
  }),

  addAccount: defineAction({
    description: "Registers one of the user's accounts (bank, card or cash).",
    request: z.object({
      name: z
        .string()
        .trim()
        .min(1, "Dê um nome para a conta (ex.: Conta principal).")
        .max(80),
      kind: z.enum(["banco", "cartao", "dinheiro", "outro"]).default("banco"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.accounts)
        .values({ name: args.name, kind: args.kind })
        .returning({ id: schema.accounts.id });
      const inserted = result[0];
      if (!inserted) throw new Error("Não foi possível salvar a conta.");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  deleteAccount: defineAction({
    description:
      "Removes one of the user's accounts; its transactions stay, unlinked.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.transactions)
        .set({ accountId: null, updatedAt: new Date() })
        .where(eq(schema.transactions.accountId, args.id));
      await db
        .delete(schema.accounts)
        .where(eq(schema.accounts.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getMonth: defineAction({
    description:
      "Returns one month's transactions, pending bills carried from earlier months, and the month's totals (income, expenses, balance, still to pay).",
    request: z.object({
      month: z.string().regex(monthRe, "Mês inválido (use AAAA-MM)."),
    }),
    response: z.object({
      month: z.string(),
      transactions: z.array(transactionShape),
      carried_pending: z.array(transactionShape),
      summary: z.object({
        income_cents: z.number(),
        expense_cents: z.number(),
        paid_expense_cents: z.number(),
        pending_expense_cents: z.number(),
        balance_cents: z.number(),
        pending_count: z.number(),
        overdue_count: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const accountRows = await db.select().from(schema.accounts);
      const nameById = new Map(accountRows.map((a) => [a.id, a.name]));
      const nameOf = (id: number | null) =>
        id == null ? null : (nameById.get(id) ?? null);

      const monthStart = `${args.month}-01`;
      const all = await db
        .select()
        .from(schema.transactions)
        .orderBy(asc(schema.transactions.date), asc(schema.transactions.id));

      const inMonth = all.filter((t) => t.date.startsWith(args.month));
      const carried = all.filter(
        (t) =>
          t.kind === "despesa" &&
          t.status === "pendente" &&
          t.date < monthStart,
      );

      const today = new Date();
      const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

      let income = 0;
      let expense = 0;
      let paidExpense = 0;
      let pendingExpense = 0;
      for (const t of inMonth) {
        if (t.kind === "receita") income += t.amountCents;
        else {
          expense += t.amountCents;
          if (t.status === "pago") paidExpense += t.amountCents;
          else pendingExpense += t.amountCents;
        }
      }
      const pendingAll = [...inMonth, ...carried].filter(
        (t) => t.kind === "despesa" && t.status === "pendente",
      );
      const overdue = pendingAll.filter(
        (t) => (t.dueDate ?? t.date) < todayStr,
      );

      return {
        month: args.month,
        transactions: inMonth.map((t) => toTransaction(t, nameOf(t.accountId))),
        carried_pending: carried.map((t) =>
          toTransaction(t, nameOf(t.accountId)),
        ),
        summary: {
          income_cents: income,
          expense_cents: expense,
          paid_expense_cents: paidExpense,
          pending_expense_cents:
            pendingExpense +
            carried.reduce((sum, t) => sum + t.amountCents, 0),
          balance_cents: income - expense,
          pending_count: pendingAll.length,
          overdue_count: overdue.length,
        },
      };
    },
  }),

  addTransaction: defineAction({
    description: "Adds an income or expense entry.",
    request: z.object(transactionInput),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.transactions)
        .values({
          accountId: args.account_id ?? null,
          kind: args.kind,
          description: args.description,
          amountCents: args.amount_cents,
          date: args.date,
          dueDate: args.due_date ?? null,
          status: args.status,
          category: args.category,
          notes: args.notes ?? null,
          recurring: args.recurring ? 1 : 0,
        })
        .returning({ id: schema.transactions.id });
      const inserted = result[0];
      if (!inserted) throw new Error("Não foi possível salvar o lançamento.");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateTransaction: defineAction({
    description: "Edits an existing income or expense entry.",
    request: z.object({ id: z.number().int().positive(), ...transactionInput }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.transactions)
        .set({
          accountId: args.account_id ?? null,
          kind: args.kind,
          description: args.description,
          amountCents: args.amount_cents,
          date: args.date,
          dueDate: args.due_date ?? null,
          status: args.status,
          category: args.category,
          notes: args.notes ?? null,
          recurring: args.recurring ? 1 : 0,
          updatedAt: new Date(),
        })
        .where(eq(schema.transactions.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setTransactionStatus: defineAction({
    description: "Marks a bill or income as paid/received or back to pending.",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["pago", "pendente"]),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.transactions)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.transactions.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteTransaction: defineAction({
    description: "Deletes an income or expense entry.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.transactions)
        .where(eq(schema.transactions.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  seedExampleData: defineAction({
    description:
      "One-time import of clearly fictional example figures (two incomes, the user's half of a few shared fixed costs, and a few solo bills) so the app can be demoed empty. Runs only when the tracker is completely empty; never overwrites existing data.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean(), count: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.transactions);
      if ((existing[0]?.n ?? 0) > 0) {
        return { seeded: false, count: 0 };
      }
      // Example data only — fictional values, no real person or household.
      // Two incomes (both received on the 5th), the user's half of each
      // shared fixed cost, and a few solo bills.
      const today = new Date();
      const seedDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-05`;
      const rows: Array<typeof schema.transactions.$inferInsert> = [
        {
          kind: "receita",
          description: "Salário",
          amountCents: 500_000,
          date: seedDate,
          status: "pago",
          category: "Receita",
          notes: "Exemplo: recebido todo dia 5.",
          recurring: 1,
        },
        {
          kind: "receita",
          description: "Freelance",
          amountCents: 200_000,
          date: seedDate,
          status: "pago",
          category: "Receita",
          notes: "Exemplo: recebido todo dia 5.",
          recurring: 1,
        },
        {
          kind: "despesa",
          description: "Aluguel — sua metade",
          amountCents: 75_000,
          date: seedDate,
          dueDate: seedDate,
          status: "pago",
          category: "Casa — dividido",
          notes: "Exemplo: total de R$ 1.500,00 dividido com outra pessoa.",
          recurring: 1,
        },
        {
          kind: "despesa",
          description: "Internet — sua metade",
          amountCents: 15_000,
          date: seedDate,
          dueDate: seedDate,
          status: "pago",
          category: "Casa — dividido",
          notes: "Exemplo: total de R$ 300,00 dividido com outra pessoa.",
          recurring: 1,
        },
        {
          kind: "despesa",
          description: "Luz — sua metade",
          amountCents: 10_000,
          date: seedDate,
          dueDate: seedDate,
          status: "pago",
          category: "Casa — dividido",
          notes: "Exemplo: total de R$ 200,00 dividido com outra pessoa.",
          recurring: 1,
        },
        {
          kind: "despesa",
          description: "Parcela do carro",
          amountCents: 45_000,
          date: seedDate,
          dueDate: seedDate,
          status: "pago",
          category: "Transporte",
          recurring: 1,
        },
        {
          kind: "despesa",
          description: "Plano de saúde",
          amountCents: 30_000,
          date: seedDate,
          dueDate: seedDate,
          status: "pendente",
          category: "Saúde",
          notes: "Exemplo: ainda não pago neste mês.",
          recurring: 0,
        },
        {
          kind: "despesa",
          description: "Curso online",
          amountCents: 25_000,
          date: seedDate,
          dueDate: seedDate,
          status: "pendente",
          category: "Educação",
          notes: "Exemplo: ainda não pago neste mês.",
          recurring: 0,
        },
      ];
      for (const row of rows) {
        await db.insert(schema.transactions).values(row);
      }
      ctx.invalidateQueries();
      return { seeded: true, count: rows.length };
    },
  }),

  recentActivity: defineAction({
    description: "Returns the most recently added transactions, newest first.",
    request: z.object({ limit: z.number().int().positive().max(50).default(10) }),
    response: z.object({ transactions: z.array(transactionShape) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const accountRows = await db.select().from(schema.accounts);
      const nameById = new Map(accountRows.map((a) => [a.id, a.name]));
      const rows = await db
        .select()
        .from(schema.transactions)
        .orderBy(desc(schema.transactions.id))
        .limit(args.limit);
      return {
        transactions: rows.map((r) =>
          toTransaction(r, r.accountId == null ? null : (nameById.get(r.accountId) ?? null)),
        ),
      };
    },
  }),
} satisfies ActionsModule;
