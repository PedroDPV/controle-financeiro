// Drizzle schema for Controle Financeiro.
//
// The user's own money only: bank accounts they register, plus income/expense
// transactions per month, each with a paid/pending status so they can see at a
// glance what is still left to pay.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["banco", "cartao", "dinheiro", "outro"],
  })
    .notNull()
    .default("banco"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const creditCards = sqliteTable("credit_cards", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  /** Total credit limit, in cents. 0 = not set yet. */
  limitCents: integer("limit_cents").notNull().default(0),
  /** Invoice closing day of month (1–31) or null. */
  closingDay: integer("closing_day"),
  /** Invoice due day of month (1–31) or null. */
  dueDay: integer("due_day"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const cardPurchases = sqliteTable("card_purchases", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cardId: integer("card_id").notNull(),
  description: text("description").notNull(),
  /** Amount in cents, always positive. */
  amountCents: integer("amount_cents").notNull(),
  /** Purchase date, YYYY-MM-DD. */
  date: text("date").notNull(),
  /** Invoice month this purchase belongs to, YYYY-MM (computed from the
   * purchase date and the card's closing day). */
  invoiceMonth: text("invoice_month").notNull(),
  category: text("category").notNull().default("Outros"),
  notes: text("notes"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const cardInvoicePayments = sqliteTable("card_invoice_payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  cardId: integer("card_id").notNull(),
  /** Invoice month that was paid, YYYY-MM. */
  invoiceMonth: text("invoice_month").notNull(),
  /** Amount paid, in cents (the invoice total at payment time). */
  amountCents: integer("amount_cents").notNull(),
  /** Payment date, YYYY-MM-DD. */
  paidDate: text("paid_date").notNull(),
  /** The single month-tab transaction created for this payment, if any. */
  transactionId: integer("transaction_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const transactions = sqliteTable("transactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id"),
  kind: text("kind", { enum: ["receita", "despesa"] }).notNull(),
  description: text("description").notNull(),
  /** Amount in cents, always positive; `kind` carries the sign. */
  amountCents: integer("amount_cents").notNull(),
  /** Competence date of the entry, YYYY-MM-DD. */
  date: text("date").notNull(),
  /** Optional due date, YYYY-MM-DD. */
  dueDate: text("due_date"),
  status: text("status", { enum: ["pago", "pendente"] })
    .notNull()
    .default("pendente"),
  category: text("category").notNull().default("Outros"),
  notes: text("notes"),
  recurring: integer("recurring").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
