// Actions for Controle Financeiro — a personal finance tracker.
//
// Data model: accounts (bank accounts/cards) and transactions
// (receitas and despesas) with a pago/pendente status. Amounts are integer
// cents. All copy and validation messages are in pt-BR.

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { asc, desc, eq, sql } from "drizzle-orm";
import * as schema from "./schema";
import { EXAMPLE_CONFIG } from "./config.example";

const MONTH_NAMES_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Invoice month (YYYY-MM) for a purchase date, given the card's closing day.
 * Purchases after the closing day fall into next month's invoice. */
function invoiceMonthFor(date: string, closingDay: number | null): string {
  const [y = 2026, m = 1] = date.split("-").map(Number);
  const day = Number(date.slice(8, 10)) || 1;
  let year = y;
  let month = m;
  if (closingDay != null && day > closingDay) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${String(month).padStart(2, "0")}`;
}

function monthLabelPt(month: string): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  return `${MONTH_NAMES_PT[m - 1] ?? ""}/${y}`;
}

function todayStrServer(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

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

const cardShape = z.object({
  id: z.number(),
  name: z.string(),
  limit_cents: z.number(),
  closing_day: z.number().nullable(),
  due_day: z.number().nullable(),
});

const purchaseShape = z.object({
  id: z.number(),
  card_id: z.number(),
  description: z.string(),
  amount_cents: z.number(),
  date: z.string(),
  invoice_month: z.string(),
  category: z.string(),
  notes: z.string().nullable(),
});

const cardWithInvoicesShape = cardShape.extend({
  open_invoice_month: z.string(),
  open_spent_cents: z.number(),
  available_cents: z.number().nullable(),
  percent_used: z.number().nullable(),
  invoices: z.array(
    z.object({
      month: z.string(),
      total_cents: z.number(),
      count: z.number(),
      paid: z.boolean(),
    }),
  ),
});

type CardRow = typeof schema.creditCards.$inferSelect;
type PurchaseRow = typeof schema.cardPurchases.$inferSelect;

function toPurchase(row: PurchaseRow): z.infer<typeof purchaseShape> {
  return {
    id: row.id,
    card_id: row.cardId,
    description: row.description,
    amount_cents: row.amountCents,
    date: row.date,
    invoice_month: row.invoiceMonth,
    category: row.category,
    notes: row.notes,
  };
}

async function listCardsData(db: any) {
  const cards = await db.select().from(schema.creditCards).orderBy(asc(schema.creditCards.id));
  const purchases = await db.select().from(schema.cardPurchases);
  const payments = await db.select().from(schema.cardInvoicePayments);
  const paidSet = new Set(
    payments.map(
      (p: typeof schema.cardInvoicePayments.$inferSelect) =>
        `${p.cardId}:${p.invoiceMonth}`,
    ),
  );
  const today = todayStrServer();
  return cards.map((c: CardRow) => {
    const openMonth = invoiceMonthFor(today, c.closingDay);
    const byMonth = new Map<string, { total: number; count: number }>();
    for (const p of purchases) {
      if (p.cardId !== c.id) continue;
      const entry = byMonth.get(p.invoiceMonth) ?? { total: 0, count: 0 };
      entry.total += p.amountCents;
      entry.count += 1;
      byMonth.set(p.invoiceMonth, entry);
    }
    const open = byMonth.get(openMonth) ?? { total: 0, count: 0 };
    const invoices = [...byMonth.entries()]
      .map(([month, v]) => ({
        month,
        total_cents: v.total,
        count: v.count,
        paid: paidSet.has(`${c.id}:${month}`),
      }))
      .sort((a, b) => (a.month < b.month ? -1 : 1));
    return {
      id: c.id,
      name: c.name,
      limit_cents: c.limitCents,
      closing_day: c.closingDay,
      due_day: c.dueDay,
      open_invoice_month: openMonth,
      open_spent_cents: open.total,
      available_cents: c.limitCents > 0 ? c.limitCents - open.total : null,
      percent_used:
        c.limitCents > 0
          ? Math.round((open.total / c.limitCents) * 1000) / 10
          : null,
      invoices,
    };
  });
}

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

  getProjection: defineAction({
    description:
      "Projects the current month's VARIABLE spending to its end: only the day-to-day spending the user reports ad hoc (spontaneous paid expenses in the month tab plus purchases on open card invoices). Fixed bills, paid invoices, old installments, pending bills and income never enter this view. Returns the daily average per bucket (Pix/cash vs. card), the projection to the last day of the month, the per-day totals, and the per-day totals split by category.",
    request: z.object({}),
    response: z.object({
      month: z.string(),
      today: z.string(),
      days_elapsed: z.number(),
      days_in_month: z.number(),
      days_remaining: z.number(),
      pix: z.object({
        spent_cents: z.number(),
        daily_avg_cents: z.number(),
        projected_cents: z.number(),
      }),
      card: z.object({
        spent_cents: z.number(),
        daily_avg_cents: z.number(),
        projected_cents: z.number(),
      }),
      spent_total_cents: z.number(),
      daily: z.array(
        z.object({
          date: z.string(),
          pix_cents: z.number(),
          card_cents: z.number(),
        }),
      ),
      daily_categories: z.array(
        z.object({
          date: z.string(),
          category: z.string(),
          cents: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const today = todayStrServer();
      const month = today.slice(0, 7);
      const [ty = 1970, tm = 1] = today.split("-").map(Number);
      const daysInMonth = new Date(ty, tm, 0).getDate();
      const daysElapsed = Number(today.slice(8, 10)) || 1;
      const daysRemaining = daysInMonth - daysElapsed;

      const payments = await db.select().from(schema.cardInvoicePayments);
      // A paid invoice shows up in the month tab as a "fatura" expense, but
      // it is card money from the previous cycle — never count it as Pix,
      // or the projection double-counts the card bucket.
      const invoiceTxIds = new Set(
        payments
          .map((p) => p.transactionId)
          .filter((id): id is number => id != null),
      );
      const paidInvoiceKeys = new Set(
        payments.map((p) => `${p.cardId}:${p.invoiceMonth}`),
      );

      const dailyMap = new Map<string, { pix: number; card: number }>();
      for (let d = 1; d <= daysElapsed; d++) {
        dailyMap.set(`${month}-${String(d).padStart(2, "0")}`, {
          pix: 0,
          card: 0,
        });
      }
      const addDaily = (date: string, bucket: "pix" | "card", cents: number) => {
        const entry = dailyMap.get(date);
        if (entry) entry[bucket] += cents;
      };

      // Variable spending per day, split by category, so the tab can show
      // what the money went on each day (all categories or one at a time).
      const categoryMap = new Map<string, Map<string, number>>();
      const addCategory = (date: string, category: string, cents: number) => {
        let byCategory = categoryMap.get(date);
        if (!byCategory) {
          byCategory = new Map();
          categoryMap.set(date, byCategory);
        }
        byCategory.set(category, (byCategory.get(category) ?? 0) + cents);
      };

      // This view is ONLY about variable spending: fixed bills, paid
      // invoices, old installments, pending bills and income never count
      // here — not in the totals, not in the daily average, nowhere.
      let pixSpent = 0;
      const txs = await db.select().from(schema.transactions);
      for (const t of txs) {
        if (t.kind !== "despesa" || t.status !== "pago") continue;
        if (!t.date.startsWith(month) || t.date > today) continue;
        // Out: fixed (recurring) bills, anything registered with a due
        // date (the user's bills), and paid card invoices (card money from
        // the previous cycle, already covered by the card bucket's own
        // history — counting it here would double-count).
        if (t.recurring === 1 || t.dueDate != null || invoiceTxIds.has(t.id)) {
          continue;
        }
        pixSpent += t.amountCents;
        addDaily(t.date, "pix", t.amountCents);
        addCategory(t.date, t.category, t.amountCents);
      }

      let cardSpent = 0;
      const purchases = await db.select().from(schema.cardPurchases);
      for (const p of purchases) {
        if (!p.date.startsWith(month) || p.date > today) continue;
        if (paidInvoiceKeys.has(`${p.cardId}:${p.invoiceMonth}`)) continue;
        // "Parcelas antigas" entries are a pre-existing invoice balance
        // registered as one lump sum, not spending of this month: out.
        if (p.description.toLowerCase().includes("parcelas antigas")) {
          continue;
        }
        cardSpent += p.amountCents;
        addDaily(p.date, "card", p.amountCents);
        addCategory(p.date, p.category, p.amountCents);
      }

      const project = (spent: number) => {
        const avg = spent / daysElapsed;
        return { avg, projected: Math.round(avg * daysInMonth) };
      };
      const pixProj = project(pixSpent);
      const cardProj = project(cardSpent);

      return {
        month,
        today,
        days_elapsed: daysElapsed,
        days_in_month: daysInMonth,
        days_remaining: daysRemaining,
        pix: {
          spent_cents: pixSpent,
          daily_avg_cents: pixProj.avg,
          projected_cents: pixProj.projected,
        },
        card: {
          spent_cents: cardSpent,
          daily_avg_cents: cardProj.avg,
          projected_cents: cardProj.projected,
        },
        spent_total_cents: pixSpent + cardSpent,
        daily: [...dailyMap.entries()].map(([date, v]) => ({
          date,
          pix_cents: v.pix,
          card_cents: v.card,
        })),
        daily_categories: [...categoryMap.entries()].flatMap(
          ([date, byCategory]) =>
            [...byCategory.entries()].map(([category, cents]) => ({
              date,
              category,
              cents,
            })),
        ),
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
      // Example data only — fictional values from config.example.ts.
      // No real person or household. Edit that file to change the demo data.
      const today = new Date();
      const seedMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
      const seedDate = (day: number) =>
        `${seedMonth}-${String(day).padStart(2, "0")}`;
      const rows: Array<typeof schema.transactions.$inferInsert> = [
        ...EXAMPLE_CONFIG.incomes.map((inc) => ({
          kind: "receita" as const,
          description: inc.description,
          amountCents: inc.amountCents,
          date: seedDate(inc.day),
          status: "pago" as const,
          category: "Receita",
          notes: "Exemplo: recebido todo mês.",
          recurring: inc.recurring ? 1 : 0,
        })),
        ...EXAMPLE_CONFIG.fixedCosts.map((cost) => ({
          kind: "despesa" as const,
          description: cost.description,
          // Custo dividido: lança só a metade (50%) da pessoa.
          amountCents: cost.split
            ? Math.round(cost.amountCents / 2)
            : cost.amountCents,
          date: seedDate(cost.day),
          dueDate: seedDate(cost.day),
          status: (cost.recurring ? "pago" : "pendente") as "pago" | "pendente",
          category: cost.category,
          notes: cost.split
            ? "Exemplo: total dividido com outra pessoa — lançado só a metade."
            : cost.recurring
              ? "Exemplo."
              : "Exemplo: ainda não pago neste mês.",
          recurring: cost.recurring ? 1 : 0,
        })),
      ];
      for (const row of rows) {
        await db.insert(schema.transactions).values(row);
      }
      ctx.invalidateQueries();
      return { seeded: true, count: rows.length };
    },
  }),

  seedExampleCards: defineAction({
    description:
      "One-time import of clearly fictional example credit cards and purchases from config.example.ts, so the Cards tab can be demoed empty. Runs only when no card is registered yet; never overwrites existing data.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean(), count: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.creditCards);
      if ((existing[0]?.n ?? 0) > 0) {
        return { seeded: false, count: 0 };
      }
      const today = new Date();
      const seedMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
      const seedDate = `${seedMonth}-05`;
      const idByName = new Map<string, number>();
      for (const card of EXAMPLE_CONFIG.creditCards) {
        const inserted = await db
          .insert(schema.creditCards)
          .values({
            name: card.name,
            limitCents: card.limitCents,
            closingDay: card.closingDay,
            dueDay: card.dueDay,
          })
          .returning({ id: schema.creditCards.id });
        if (inserted[0]) idByName.set(card.name, inserted[0].id);
      }
      let count = idByName.size;
      for (const p of EXAMPLE_CONFIG.cardPurchases) {
        const cardId = idByName.get(p.cardName);
        if (!cardId) continue;
        const card = EXAMPLE_CONFIG.creditCards.find((c) => c.name === p.cardName);
        await db.insert(schema.cardPurchases).values({
          cardId,
          description: p.description,
          amountCents: p.amountCents,
          date: seedDate,
          invoiceMonth: invoiceMonthFor(seedDate, card?.closingDay ?? null),
          category: p.category,
          notes: "Exemplo.",
        });
        count += 1;
      }
      ctx.invalidateQueries();
      return { seeded: true, count };
    },
  }),

  clearAllData: defineAction({
    description:
      "Deletes ALL data (transactions, accounts, credit cards, card purchases and invoice payments) so the user can start over with their own data. Use only after confirmation in the app.",
    request: z.object({ confirm: z.literal("APAGAR TUDO") }),
    response: okResponse,
    handler: async (ctx): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.cardInvoicePayments);
      await db.delete(schema.cardPurchases);
      await db.delete(schema.creditCards);
      await db.delete(schema.transactions);
      await db.delete(schema.accounts);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listCards: defineAction({
    description:
      "Lists the credit cards with each card's open-invoice total, limit, available balance, percent used, and a summary of every invoice that has purchases.",
    request: z.object({}),
    response: z.object({ cards: z.array(cardWithInvoicesShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      return { cards: await listCardsData(db) };
    },
  }),

  addCard: defineAction({
    description:
      "Registers a credit card, with its limit and optional closing/due days.",
    request: z.object({
      name: z.string().trim().min(1, "Dê um nome para o cartão.").max(80),
      limit_cents: z.number().int().min(0).max(999_999_999_99),
      closing_day: z.number().int().min(1).max(31).nullable().optional(),
      due_day: z.number().int().min(1).max(31).nullable().optional(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.creditCards)
        .values({
          name: args.name,
          limitCents: args.limit_cents,
          closingDay: args.closing_day ?? null,
          dueDay: args.due_day ?? null,
        })
        .returning({ id: schema.creditCards.id });
      const inserted = result[0];
      if (!inserted) throw new Error("Não foi possível salvar o cartão.");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  updateCard: defineAction({
    description:
      "Edits a credit card (name, limit, closing/due days). Recomputes which invoice each purchase belongs to when the closing day changes.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(80),
      limit_cents: z.number().int().min(0).max(999_999_999_99),
      closing_day: z.number().int().min(1).max(31).nullable().optional(),
      due_day: z.number().int().min(1).max(31).nullable().optional(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.creditCards)
        .set({
          name: args.name,
          limitCents: args.limit_cents,
          closingDay: args.closing_day ?? null,
          dueDay: args.due_day ?? null,
        })
        .where(eq(schema.creditCards.id, args.id));
      const purchases = await db
        .select()
        .from(schema.cardPurchases)
        .where(eq(schema.cardPurchases.cardId, args.id));
      for (const p of purchases) {
        await db
          .update(schema.cardPurchases)
          .set({
            invoiceMonth: invoiceMonthFor(p.date, args.closing_day ?? null),
          })
          .where(eq(schema.cardPurchases.id, p.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCard: defineAction({
    description:
      "Removes a credit card together with its purchases and invoice payment records.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.cardInvoicePayments)
        .where(eq(schema.cardInvoicePayments.cardId, args.id));
      await db
        .delete(schema.cardPurchases)
        .where(eq(schema.cardPurchases.cardId, args.id));
      await db
        .delete(schema.creditCards)
        .where(eq(schema.creditCards.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  mergeCards: defineAction({
    description:
      "Merges two credit cards into one: every purchase and invoice payment of the source card moves to the target card, the limit becomes the sum of both, and the source card is removed. Use it when two registered cards turn out to be the same account (for example a physical card and its virtual card). Purchase history is fully preserved.",
    request: z.object({
      source_card_id: z.number().int().positive(),
      target_card_id: z.number().int().positive(),
    }),
    response: z.object({
      merged: z.boolean(),
      card_id: z.number().nullable(),
      moved_purchases: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.source_card_id === args.target_card_id) {
        return {
          merged: false,
          card_id: args.target_card_id,
          moved_purchases: 0,
        };
      }
      const [target] = await db
        .select()
        .from(schema.creditCards)
        .where(eq(schema.creditCards.id, args.target_card_id));
      const [source] = await db
        .select()
        .from(schema.creditCards)
        .where(eq(schema.creditCards.id, args.source_card_id));
      if (!target || !source) {
        return { merged: false, card_id: null, moved_purchases: 0 };
      }
      const purchases = await db
        .select()
        .from(schema.cardPurchases)
        .where(eq(schema.cardPurchases.cardId, source.id));
      for (const p of purchases) {
        await db
          .update(schema.cardPurchases)
          .set({ cardId: target.id })
          .where(eq(schema.cardPurchases.id, p.id));
      }
      const sourcePayments = await db
        .select()
        .from(schema.cardInvoicePayments)
        .where(eq(schema.cardInvoicePayments.cardId, source.id));
      if (sourcePayments.length > 0) {
        const targetPayments = await db
          .select()
          .from(schema.cardInvoicePayments)
          .where(eq(schema.cardInvoicePayments.cardId, target.id));
        const targetMonths = new Set(
          targetPayments.map((p) => p.invoiceMonth),
        );
        for (const pay of sourcePayments) {
          if (targetMonths.has(pay.invoiceMonth)) {
            // Same invoice month already has a payment on the target:
            // fold the amount into it and drop the duplicate record.
            // The month-tab expense it created stays untouched.
            const existing = targetPayments.find(
              (p) => p.invoiceMonth === pay.invoiceMonth,
            );
            if (existing) {
              await db
                .update(schema.cardInvoicePayments)
                .set({ amountCents: existing.amountCents + pay.amountCents })
                .where(eq(schema.cardInvoicePayments.id, existing.id));
            }
            await db
              .delete(schema.cardInvoicePayments)
              .where(eq(schema.cardInvoicePayments.id, pay.id));
          } else {
            await db
              .update(schema.cardInvoicePayments)
              .set({ cardId: target.id })
              .where(eq(schema.cardInvoicePayments.id, pay.id));
          }
        }
      }
      await db
        .update(schema.creditCards)
        .set({ limitCents: target.limitCents + source.limitCents })
        .where(eq(schema.creditCards.id, target.id));
      await db
        .delete(schema.creditCards)
        .where(eq(schema.creditCards.id, source.id));
      ctx.invalidateQueries();
      return {
        merged: true,
        card_id: target.id,
        moved_purchases: purchases.length,
      };
    },
  }),

  getCardInvoice: defineAction({
    description:
      "Returns one invoice (fatura) of a card: its purchases, total, and whether it has been paid.",
    request: z.object({
      card_id: z.number().int().positive(),
      invoice_month: z.string().regex(monthRe, "Mês inválido (use AAAA-MM)."),
    }),
    response: z.object({
      card_id: z.number(),
      invoice_month: z.string(),
      purchases: z.array(purchaseShape),
      total_cents: z.number(),
      paid: z.boolean(),
      paid_date: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.cardPurchases)
        .where(eq(schema.cardPurchases.cardId, args.card_id))
        .orderBy(asc(schema.cardPurchases.date), asc(schema.cardPurchases.id));
      const inInvoice = rows.filter((r) => r.invoiceMonth === args.invoice_month);
      const payments = await db
        .select()
        .from(schema.cardInvoicePayments)
        .where(eq(schema.cardInvoicePayments.cardId, args.card_id));
      const paid = payments.find((p) => p.invoiceMonth === args.invoice_month);
      return {
        card_id: args.card_id,
        invoice_month: args.invoice_month,
        purchases: inInvoice.map(toPurchase),
        total_cents: inInvoice.reduce((s, r) => s + r.amountCents, 0),
        paid: paid != null,
        paid_date: paid?.paidDate ?? null,
      };
    },
  }),

  addCardPurchase: defineAction({
    description:
      "Registers a purchase on a credit card; it lands in the invoice determined by the purchase date and the card's closing day.",
    request: z.object({
      card_id: z.number().int().positive(),
      description: z.string().trim().min(1, "Escreva o que foi comprado.").max(120),
      amount_cents: z.number().int().positive().max(999_999_999_99),
      date: z.string().regex(dateRe, "Data inválida."),
      category: z.string().trim().min(1).max(60).default("Outros"),
      notes: z.string().trim().max(500).nullable().optional(),
    }),
    response: z.object({ id: z.number(), invoice_month: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const card = await db
        .select()
        .from(schema.creditCards)
        .where(eq(schema.creditCards.id, args.card_id));
      if (!card[0]) throw new Error("Cartão não encontrado.");
      const invoiceMonth = invoiceMonthFor(args.date, card[0].closingDay);
      const result = await db
        .insert(schema.cardPurchases)
        .values({
          cardId: args.card_id,
          description: args.description,
          amountCents: args.amount_cents,
          date: args.date,
          invoiceMonth,
          category: args.category,
          notes: args.notes ?? null,
        })
        .returning({ id: schema.cardPurchases.id });
      const inserted = result[0];
      if (!inserted) throw new Error("Não foi possível salvar a compra.");
      ctx.invalidateQueries();
      return { id: inserted.id, invoice_month: invoiceMonth };
    },
  }),

  updateCardPurchase: defineAction({
    description:
      "Edits a card purchase; its invoice is recomputed from the new date and the card's closing day.",
    request: z.object({
      id: z.number().int().positive(),
      description: z.string().trim().min(1).max(120),
      amount_cents: z.number().int().positive().max(999_999_999_99),
      date: z.string().regex(dateRe, "Data inválida."),
      category: z.string().trim().min(1).max(60).default("Outros"),
      notes: z.string().trim().max(500).nullable().optional(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.cardPurchases)
        .where(eq(schema.cardPurchases.id, args.id));
      const purchase = rows[0];
      if (!purchase) throw new Error("Compra não encontrada.");
      const card = await db
        .select()
        .from(schema.creditCards)
        .where(eq(schema.creditCards.id, purchase.cardId));
      await db
        .update(schema.cardPurchases)
        .set({
          description: args.description,
          amountCents: args.amount_cents,
          date: args.date,
          invoiceMonth: invoiceMonthFor(args.date, card[0]?.closingDay ?? null),
          category: args.category,
          notes: args.notes ?? null,
        })
        .where(eq(schema.cardPurchases.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCardPurchase: defineAction({
    description: "Deletes a purchase from a credit card invoice.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.cardPurchases)
        .where(eq(schema.cardPurchases.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  payInvoice: defineAction({
    description:
      "Marks a card invoice as paid and creates the matching paid expense in the month tab on the payment date. The purchases stay in the card tab; nothing is double-counted.",
    request: z.object({
      card_id: z.number().int().positive(),
      invoice_month: z.string().regex(monthRe, "Mês inválido (use AAAA-MM)."),
      date: z.string().regex(dateRe, "Data inválida."),
      account_id: z.number().int().positive().nullable().optional(),
    }),
    response: okResponse,
    handler: async (ctx, args): Promise<z.infer<typeof okResponse>> => {
      const db = ctx.db<typeof schema>();
      const card = await db
        .select()
        .from(schema.creditCards)
        .where(eq(schema.creditCards.id, args.card_id));
      if (!card[0]) throw new Error("Cartão não encontrado.");
      const existing = await db
        .select()
        .from(schema.cardInvoicePayments)
        .where(eq(schema.cardInvoicePayments.cardId, args.card_id));
      if (existing.some((p) => p.invoiceMonth === args.invoice_month)) {
        throw new Error("Essa fatura já está marcada como paga.");
      }
      const purchases = await db
        .select()
        .from(schema.cardPurchases)
        .where(eq(schema.cardPurchases.cardId, args.card_id));
      const total = purchases
        .filter((p) => p.invoiceMonth === args.invoice_month)
        .reduce((s, p) => s + p.amountCents, 0);
      if (total <= 0) throw new Error("Essa fatura não tem compras para pagar.");
      const insertedTx = await db
        .insert(schema.transactions)
        .values({
          accountId: args.account_id ?? null,
          kind: "despesa",
          description: `Fatura ${card[0].name} (${monthLabelPt(args.invoice_month)})`,
          amountCents: total,
          date: args.date,
          dueDate: args.date,
          status: "pago",
          category: "Cartão de crédito",
          notes: "Pagamento da fatura fechada — as compras continuam na aba Cartões.",
          recurring: 0,
        })
        .returning({ id: schema.transactions.id });
      await db.insert(schema.cardInvoicePayments).values({
        cardId: args.card_id,
        invoiceMonth: args.invoice_month,
        amountCents: total,
        paidDate: args.date,
        transactionId: insertedTx[0]?.id ?? null,
      });
      ctx.invalidateQueries();
      return { ok: true };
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
