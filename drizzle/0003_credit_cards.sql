CREATE TABLE credit_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  limit_cents INTEGER NOT NULL DEFAULT 0,
  closing_day INTEGER,
  due_day INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE card_purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id INTEGER NOT NULL,
  description TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  date TEXT NOT NULL,
  invoice_month TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Outros',
  notes TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE card_invoice_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  card_id INTEGER NOT NULL,
  invoice_month TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  paid_date TEXT NOT NULL,
  transaction_id INTEGER,
  created_at INTEGER NOT NULL
);
