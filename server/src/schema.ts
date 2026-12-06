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
