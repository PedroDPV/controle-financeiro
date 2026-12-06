import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type MonthData = ApiResponse<typeof api, "getMonth">;
type Tx = MonthData["transactions"][number];
type Account = ApiResponse<typeof api, "listAccounts">["accounts"][number];
type Card = ApiResponse<typeof api, "listCards">["cards"][number];
type Purchase = ApiResponse<typeof api, "getCardInvoice">["purchases"][number];

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const CATEGORIES = [
  "Receita", "Casa — dividido", "Casa", "Mercado", "Saúde", "Filhos",
  "Transporte", "Educação", "Lazer", "Outros",
];

const ACCOUNT_KINDS: Array<{ value: Account["kind"]; label: string }> = [
  { value: "banco", label: "Banco" },
  { value: "cartao", label: "Cartão" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "outro", label: "Outro" },
];

function fmtBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function monthLabel(month: string): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1] ?? ""} de ${y}`;
}

function monthShort(month: string): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1] ?? ""}/${y}`;
}

function shiftMonth(month: string, delta: number): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function dayOf(date: string): number {
  return Number(date.slice(8, 10)) || 1;
}

function parseBRLToCents(raw: string): number | null {
  const s = raw.replace(/[^\d.,]/g, "");
  if (!s) return null;
  const normalized = s.includes(",")
    ? s.replace(/\./g, "").replace(",", ".")
    : s;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}

function isOverdue(t: Tx): boolean {
  return t.status === "pendente" && (t.due_date ?? t.date) < todayStr();
}

function statusWord(t: Tx): string {
  if (t.kind === "receita") return t.status === "pago" ? "Recebido" : "A receber";
  return t.status === "pago" ? "Pago" : "Falta pagar";
}

/* ---------------- Transaction form ---------------- */

type TxFormValues = {
  kind: "receita" | "despesa";
  description: string;
  amount_cents: number;
  date: string;
  due_date: string | null;
  status: "pago" | "pendente";
  category: string;
  account_id: number | null;
  notes: string | null;
  recurring: boolean;
};

function TransactionForm({
  initial,
  accounts,
  defaultDate,
  saving,
  error,
  onSubmit,
  onCancel,
  onDelete,
}: {
  initial: Tx | null;
  accounts: Account[];
  defaultDate: string;
  saving: boolean;
  error: string | null;
  onSubmit: (values: TxFormValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [kind, setKind] = useState<"receita" | "despesa">(initial?.kind ?? "despesa");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amountText, setAmountText] = useState(
    initial ? centsToInput(initial.amount_cents) : "",
  );
  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [dueDate, setDueDate] = useState(initial?.due_date ?? "");
  const [status, setStatus] = useState<"pago" | "pendente">(initial?.status ?? "pendente");
  const [category, setCategory] = useState(initial?.category ?? "Outros");
  const [accountId, setAccountId] = useState<string>(
    initial?.account_id != null ? String(initial.account_id) : "",
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [recurring, setRecurring] = useState(initial?.recurring ?? false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!description.trim()) {
      setLocalError("Escreva o que é o lançamento (ex.: Aluguel).");
      return;
    }
    const cents = parseBRLToCents(amountText);
    if (cents == null) {
      setLocalError("Confira o valor — use algo como 250 ou 1.250,90.");
      return;
    }
    if (!date) {
      setLocalError("Escolha a data do lançamento.");
      return;
    }
    setLocalError(null);
    onSubmit({
      kind,
      description: description.trim(),
      amount_cents: cents,
      date,
      due_date: dueDate ? dueDate : null,
      status,
      category: category.trim() || "Outros",
      account_id: accountId ? Number(accountId) : null,
      notes: notes.trim() ? notes.trim() : null,
      recurring,
    });
  }

  const shownError = localError ?? error;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4"
    >
      <div className="flex gap-2" role="group" aria-label="Tipo do lançamento">
        <button
          type="button"
          aria-pressed={kind === "despesa"}
          onClick={() => setKind("despesa")}
          className={`flex-1 rounded-[var(--radius)] border px-3 py-2 text-sm font-medium ${
            kind === "despesa"
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
              : "border-[var(--border)] text-[var(--text)]"
          }`}
        >
          Despesa
        </button>
        <button
          type="button"
          aria-pressed={kind === "receita"}
          onClick={() => setKind("receita")}
          className={`flex-1 rounded-[var(--radius)] border px-3 py-2 text-sm font-medium ${
            kind === "receita"
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
              : "border-[var(--border)] text-[var(--text)]"
          }`}
        >
          Receita
        </button>
      </div>

      <label className="mt-4 block text-sm font-medium" htmlFor="tx-desc">
        O que é?
      </label>
      <input
        id="tx-desc"
        {...FIELDS.addTransaction.description}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex.: Aluguel, Mercado, Salário…"
        className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
      />

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="tx-amount">
            Valor (R$)
          </label>
          <input
            id="tx-amount"
            type="text"
            inputMode="decimal"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            placeholder="0,00"
            className="money mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="tx-category">
            Categoria
          </label>
          <input
            id="tx-category"
            {...FIELDS.addTransaction.category}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            list="tx-categories"
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
          <datalist id="tx-categories">
            {CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="tx-date">
            Data
          </label>
          <input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="tx-due">
            Vencimento (se tiver)
          </label>
          <input
            id="tx-due"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="tx-account">
            Conta
          </label>
          <select
            id="tx-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          >
            <option value="">Sem conta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className="block text-sm font-medium">Situação</span>
          <div className="mt-1 flex gap-2" role="group" aria-label="Situação do lançamento">
            <button
              type="button"
              aria-pressed={status === "pendente"}
              onClick={() => setStatus("pendente")}
              className={`flex-1 rounded-[var(--radius)] border px-2 py-2 text-sm ${
                status === "pendente"
                  ? "border-[var(--amber)] text-[var(--amber)]"
                  : "border-[var(--border)] text-[var(--dim)]"
              }`}
            >
              Falta pagar
            </button>
            <button
              type="button"
              aria-pressed={status === "pago"}
              onClick={() => setStatus("pago")}
              className={`flex-1 rounded-[var(--radius)] border px-2 py-2 text-sm ${
                status === "pago"
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-[var(--border)] text-[var(--dim)]"
              }`}
            >
              Pago
            </button>
          </div>
        </div>
      </div>

      <label className="mt-4 block text-sm font-medium" htmlFor="tx-notes">
        Anotação (opcional)
      </label>
      <input
        id="tx-notes"
        {...FIELDS.addTransaction.notes}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Ex.: dividido com outra pessoa"
        className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
      />

      <label className="mt-4 flex min-h-9 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={recurring}
          onChange={(e) => setRecurring(e.target.checked)}
          className="h-5 w-5"
        />
        Repete todo mês (conta fixa)
      </label>

      {shownError && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {shownError}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-ink)] disabled:opacity-50"
        >
          {saving ? "Salvando…" : initial ? "Salvar alterações" : "Adicionar"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[var(--radius)] border border-[var(--border)] px-4 py-2.5 text-[var(--text)]"
        >
          Cancelar
        </button>
      </div>

      {initial && onDelete && (
        <button
          type="button"
          onClick={() => (confirmingDelete ? onDelete() : setConfirmingDelete(true))}
          className="mt-3 w-full rounded-[var(--radius)] border border-[var(--danger)] px-4 py-2 text-sm text-[var(--danger)]"
        >
          {confirmingDelete
            ? "Toque de novo para excluir de vez"
            : "Excluir lançamento"}
        </button>
      )}
    </form>
  );
}

/* ---------------- Rows ---------------- */

function PendingRow({
  t,
  carriedFrom,
  onPaid,
}: {
  t: Tx;
  carriedFrom?: string;
  onPaid: (t: Tx) => void;
}) {
  const overdue = isOverdue(t);
  const due = t.due_date ?? t.date;
  return (
    <li className="flex items-center gap-3 border-b border-[var(--border)] py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{t.description}</p>
        <p className="text-sm text-[var(--dim)]">
          {overdue ? (
            <span className="text-[var(--danger)]">
              Venceu dia {dayOf(due)}
            </span>
          ) : (
            <>Vence dia {dayOf(due)}</>
          )}
          {carriedFrom ? <> · de {carriedFrom}</> : null}
          {t.account_name ? <> · {t.account_name}</> : null}
        </p>
      </div>
      <p className="money text-base font-semibold text-[var(--amber)]">
        {fmtBRL(t.amount_cents)}
      </p>
      <button
        type="button"
        onClick={() => onPaid(t)}
        aria-label={`Marcar ${t.description} como pago`}
        className="rounded-[var(--radius)] bg-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-ink)]"
      >
        Paguei
      </button>
    </li>
  );
}

function TxRow({
  t,
  onToggleStatus,
  onEdit,
}: {
  t: Tx;
  onToggleStatus: (t: Tx) => void;
  onEdit: (t: Tx) => void;
}) {
  const paid = t.status === "pago";
  return (
    <li className="flex items-center gap-3 border-b border-[var(--border)] py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{t.description}</p>
        <p className="truncate text-sm text-[var(--dim)]">
          {t.category} · dia {dayOf(t.date)}
          {t.due_date && t.due_date !== t.date
            ? ` · vence dia ${dayOf(t.due_date)}`
            : ""}
          {t.account_name ? ` · ${t.account_name}` : ""}
          {t.recurring ? " · todo mês" : ""}
        </p>
        {t.notes && (
          <p className="truncate text-sm text-[var(--dim)]">{t.notes}</p>
        )}
      </div>
      <div className="text-right">
        <p
          className={`money text-base font-semibold ${
            t.kind === "receita" ? "text-[var(--accent)]" : ""
          }`}
        >
          {t.kind === "receita" ? "+" : "−"} {fmtBRL(t.amount_cents)}
        </p>
        <button
          type="button"
          onClick={() => onToggleStatus(t)}
          aria-label={`${t.description}: ${statusWord(t)}. Toque para mudar.`}
          className={`mt-0.5 text-sm font-medium ${
            paid ? "text-[var(--accent)]" : "text-[var(--amber)]"
          }`}
        >
          {statusWord(t)}
        </button>
      </div>
      <button
        type="button"
        onClick={() => onEdit(t)}
        aria-label={`Editar ${t.description}`}
        className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-2 text-sm text-[var(--text)]"
      >
        Editar
      </button>
    </li>
  );
}

/* ---------------- Card forms ---------------- */

function CardForm({
  initial,
  saving,
  error,
  onSubmit,
  onCancel,
  onDelete,
}: {
  initial: Card | null;
  saving: boolean;
  error: string | null;
  onSubmit: (values: {
    name: string;
    limit_cents: number;
    closing_day: number | null;
    due_day: number | null;
  }) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [limitText, setLimitText] = useState(
    initial && initial.limit_cents > 0 ? centsToInput(initial.limit_cents) : "",
  );
  const [closing, setClosing] = useState(
    initial?.closing_day != null ? String(initial.closing_day) : "",
  );
  const [due, setDue] = useState(
    initial?.due_day != null ? String(initial.due_day) : "",
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setLocalError("Dê um nome para o cartão (ex.: Cartão principal).");
      return;
    }
    const limit = limitText.trim() ? parseBRLToCents(limitText) : 0;
    if (limit == null) {
      setLocalError("Confira o limite — use algo como 2000 ou 2.000,00.");
      return;
    }
    const closingDay = closing ? Number(closing) : null;
    const dueDay = due ? Number(due) : null;
    if (
      (closingDay != null && (closingDay < 1 || closingDay > 31)) ||
      (dueDay != null && (dueDay < 1 || dueDay > 31))
    ) {
      setLocalError("O dia de fechamento e o de vencimento vão de 1 a 31.");
      return;
    }
    setLocalError(null);
    onSubmit({
      name: name.trim(),
      limit_cents: limit,
      closing_day: closingDay,
      due_day: dueDay,
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4"
    >
      <label className="block text-sm font-medium" htmlFor="card-name">
        Nome do cartão
      </label>
      <input
        id="card-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Ex.: Cartão principal"
        className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
      />
      <div className="mt-4 grid grid-cols-3 gap-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="card-limit">
            Limite total (R$)
          </label>
          <input
            id="card-limit"
            type="text"
            inputMode="decimal"
            value={limitText}
            onChange={(e) => setLimitText(e.target.value)}
            placeholder="0,00"
            className="money mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="card-closing">
            Fecha dia
          </label>
          <input
            id="card-closing"
            type="number"
            min={1}
            max={31}
            value={closing}
            onChange={(e) => setClosing(e.target.value)}
            placeholder="25"
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="card-due">
            Vence dia
          </label>
          <input
            id="card-due"
            type="number"
            min={1}
            max={31}
            value={due}
            onChange={(e) => setDue(e.target.value)}
            placeholder="10"
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        Sem limite, o app mostra só o gasto. Compra depois do dia de
        fechamento cai na fatura do mês seguinte.
      </p>
      {(localError ?? error) && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {localError ?? error}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-ink)] disabled:opacity-50"
        >
          {saving ? "Salvando…" : initial ? "Salvar alterações" : "Adicionar cartão"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[var(--radius)] border border-[var(--border)] px-4 py-2.5 text-[var(--text)]"
        >
          Cancelar
        </button>
      </div>
      {initial && onDelete && (
        <button
          type="button"
          onClick={() => (confirmingDelete ? onDelete() : setConfirmingDelete(true))}
          className="mt-3 w-full rounded-[var(--radius)] border border-[var(--danger)] px-4 py-2 text-sm text-[var(--danger)]"
        >
          {confirmingDelete
            ? "Toque de novo para excluir o cartão e suas compras"
            : "Excluir cartão"}
        </button>
      )}
    </form>
  );
}

function PurchaseForm({
  cards,
  defaultCardId,
  defaultDate,
  saving,
  error,
  onSubmit,
  onCancel,
}: {
  cards: Card[];
  defaultCardId: number | null;
  defaultDate: string;
  saving: boolean;
  error: string | null;
  onSubmit: (values: {
    card_id: number;
    description: string;
    amount_cents: number;
    date: string;
    category: string;
  }) => void;
  onCancel: () => void;
}) {
  const [cardId, setCardId] = useState<string>(
    defaultCardId != null ? String(defaultCardId) : "",
  );
  const [description, setDescription] = useState("");
  const [amountText, setAmountText] = useState("");
  const [date, setDate] = useState(defaultDate);
  const [category, setCategory] = useState("Outros");
  const [localError, setLocalError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!cardId) {
      setLocalError("Escolha o cartão da compra.");
      return;
    }
    if (!description.trim()) {
      setLocalError("Escreva o que foi comprado.");
      return;
    }
    const cents = parseBRLToCents(amountText);
    if (cents == null) {
      setLocalError("Confira o valor — use algo como 150 ou 1.250,90.");
      return;
    }
    if (!date) {
      setLocalError("Escolha a data da compra.");
      return;
    }
    setLocalError(null);
    onSubmit({
      card_id: Number(cardId),
      description: description.trim(),
      amount_cents: cents,
      date,
      category: category.trim() || "Outros",
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4"
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="buy-card">
            Cartão
          </label>
          <select
            id="buy-card"
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          >
            <option value="">Escolha…</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="buy-date">
            Data da compra
          </label>
          <input
            id="buy-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
      </div>
      <label className="mt-4 block text-sm font-medium" htmlFor="buy-desc">
        O que foi comprado?
      </label>
      <input
        id="buy-desc"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex.: Mercado, Gasolina…"
        className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
      />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-medium" htmlFor="buy-amount">
            Valor (R$)
          </label>
          <input
            id="buy-amount"
            type="text"
            inputMode="decimal"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            placeholder="0,00"
            className="money mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
        </div>
        <div>
          <label className="block text-sm font-medium" htmlFor="buy-category">
            Categoria
          </label>
          <input
            id="buy-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            list="buy-categories"
            className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
          />
          <datalist id="buy-categories">
            {CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
      </div>
      {(localError ?? error) && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {localError ?? error}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-ink)] disabled:opacity-50"
        >
          {saving ? "Salvando…" : "Lançar compra"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-[var(--radius)] border border-[var(--border)] px-4 py-2.5 text-[var(--text)]"
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* ---------------- App ---------------- */

export function App() {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(currentMonth());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Tx | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState<Account["kind"]>("banco");
  const [accountError, setAccountError] = useState<string | null>(null);
  const [confirmingDeleteAccount, setConfirmingDeleteAccount] = useState<number | null>(null);

  const monthQuery = useQuery({
    queryKey: ["month", month],
    queryFn: () => api.getMonth({ month }),
  });
  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.listAccounts({}),
  });
  const [tab, setTab] = useState<"mes" | "cartoes">("mes");
  const [cardFormOpen, setCardFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [purchaseFormOpen, setPurchaseFormOpen] = useState(false);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<number | null>(null);
  const [confirmingPay, setConfirmingPay] = useState<number | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  const cardsQuery = useQuery({
    queryKey: ["cards"],
    queryFn: () => api.listCards({}),
  });
  const cards = cardsQuery.data?.cards ?? [];
  const selectedCard =
    cards.find((c) => c.id === selectedCardId) ?? cards[0] ?? null;
  const selectedInvoiceMonth = selectedCard?.open_invoice_month ?? currentMonth();
  const invoiceQuery = useQuery({
    queryKey: ["card-invoice", selectedCard?.id, selectedInvoiceMonth],
    queryFn: () =>
      selectedCard
        ? api.getCardInvoice({
            card_id: selectedCard.id,
            invoice_month: selectedInvoiceMonth,
          })
        : Promise.resolve(null),
    enabled: selectedCard != null,
  });

  const invalidateCards = () => {
    void queryClient.invalidateQueries({ queryKey: ["cards"] });
    void queryClient.invalidateQueries({ queryKey: ["card-invoice"] });
    void queryClient.invalidateQueries({ queryKey: ["month"] });
  };

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["month"] });
    void queryClient.invalidateQueries({ queryKey: ["accounts"] });
  };

  const saveTx = useMutation({
    mutationFn: async (values: TxFormValues) =>
      editing
        ? await api.updateTransaction({ id: editing.id, ...values })
        : await api.addTransaction(values),
    onSuccess: () => {
      invalidate();
      setFormOpen(false);
      setEditing(null);
      setFormError(null);
    },
    onError: (error) => setFormError(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async (args: { id: number; status: "pago" | "pendente" }) =>
      await api.setTransactionStatus(args),
    onSuccess: invalidate,
    onError: (error) => setNotice(error.message),
  });

  const deleteTx = useMutation({
    mutationFn: async (id: number) => await api.deleteTransaction({ id }),
    onSuccess: () => {
      invalidate();
      setFormOpen(false);
      setEditing(null);
    },
    onError: (error) => setFormError(error.message),
  });

  const addAccount = useMutation({
    mutationFn: async () =>
      await api.addAccount({ name: accountName.trim(), kind: accountKind }),
    onSuccess: () => {
      invalidate();
      setAccountName("");
      setAccountError(null);
    },
    onError: (error) => setAccountError(error.message),
  });

  const deleteAccount = useMutation({
    mutationFn: async (id: number) => await api.deleteAccount({ id }),
    onSuccess: () => {
      invalidate();
      setConfirmingDeleteAccount(null);
    },
    onError: (error) => setNotice(error.message),
  });

  const saveCard = useMutation({
    mutationFn: async (values: {
      name: string;
      limit_cents: number;
      closing_day: number | null;
      due_day: number | null;
    }) =>
      editingCard
        ? await api.updateCard({ id: editingCard.id, ...values })
        : await api.addCard(values),
    onSuccess: () => {
      invalidateCards();
      setCardFormOpen(false);
      setEditingCard(null);
      setCardError(null);
    },
    onError: (error) => setCardError(error.message),
  });

  const deleteCard = useMutation({
    mutationFn: async (id: number) => await api.deleteCard({ id }),
    onSuccess: () => {
      invalidateCards();
      setCardFormOpen(false);
      setEditingCard(null);
      if (selectedCardId != null) setSelectedCardId(null);
    },
    onError: (error) => setNotice(error.message),
  });

  const savePurchase = useMutation({
    mutationFn: async (values: {
      card_id: number;
      description: string;
      amount_cents: number;
      date: string;
      category: string;
    }) => await api.addCardPurchase(values),
    onSuccess: (result) => {
      invalidateCards();
      setPurchaseFormOpen(false);
      setPurchaseError(null);
      setNotice(
        `Compra lançada na fatura de ${monthLabel(result.invoice_month)}.`,
      );
    },
    onError: (error) => setPurchaseError(error.message),
  });

  const deletePurchase = useMutation({
    mutationFn: async (id: number) => await api.deleteCardPurchase({ id }),
    onSuccess: invalidateCards,
    onError: (error) => setNotice(error.message),
  });

  const payInvoice = useMutation({
    mutationFn: async (card: Card) =>
      await api.payInvoice({
        card_id: card.id,
        invoice_month: card.open_invoice_month,
        date: todayStr(),
      }),
    onSuccess: () => {
      invalidateCards();
      setConfirmingPay(null);
      setNotice("Fatura marcada como paga. O pagamento entrou na aba Mês.");
    },
    onError: (error) => setNotice(error.message),
  });

  const seedMonth = useMutation({
    mutationFn: async () => await api.seedExampleData({}),
    onSuccess: (result) => {
      invalidate();
      setSeedNotice(
        result.seeded
          ? `Dados de exemplo carregados (${result.count} lançamentos). Apague-os quando quiser começar com os seus.`
          : "Já existem lançamentos — os dados de exemplo não foram aplicados.",
      );
    },
    onError: (error) => setNotice(error.message),
  });

  const seedCards = useMutation({
    mutationFn: async () => await api.seedExampleCards({}),
    onSuccess: (result) => {
      invalidateCards();
      setSeedNotice(
        result.seeded
          ? `Cartões de exemplo carregados (${result.count} itens). Apague-os quando quiser começar com os seus.`
          : "Já existem cartões — os dados de exemplo não foram aplicados.",
      );
    },
    onError: (error) => setNotice(error.message),
  });

  const clearAll = useMutation({
    mutationFn: async () => await api.clearAllData({ confirm: "APAGAR TUDO" }),
    onSuccess: () => {
      invalidate();
      invalidateCards();
      setConfirmingClear(false);
      setSeedNotice("Tudo apagado. O app está vazio — comece com os seus dados.");
    },
    onError: (error) => setNotice(error.message),
  });

  const data = monthQuery.data;
  const accounts = accountsQuery.data?.accounts ?? [];
  const summary = data?.summary;
  const pendingMonth = (data?.transactions ?? []).filter(
    (t) => t.kind === "despesa" && t.status === "pendente",
  );
  const carried = data?.carried_pending ?? [];
  const hasAnything =
    (data?.transactions.length ?? 0) > 0 || carried.length > 0;
  const defaultDate =
    month === currentMonth() ? todayStr() : `${month}-05`;

  function openNew() {
    setEditing(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(t: Tx) {
    setEditing(t);
    setFormError(null);
    setFormOpen(true);
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-2xl px-4 pb-16">
        {/* Month navigation */}
        <nav
          className="flex items-center justify-between pt-4"
          aria-label="Escolher o mês"
        >
          <button
            type="button"
            onClick={() => setMonth(shiftMonth(month, -1))}
            aria-label="Mês anterior"
            className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-2 text-lg leading-none"
          >
            ‹
          </button>
          <div className="text-center">
            <p className="ledger text-xl font-semibold capitalize">
              {monthLabel(month)}
            </p>
            {month !== currentMonth() && (
              <button
                type="button"
                onClick={() => setMonth(currentMonth())}
                className="text-sm text-[var(--accent)] underline"
              >
                Voltar para este mês
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMonth(shiftMonth(month, 1))}
            aria-label="Próximo mês"
            className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-2 text-lg leading-none"
          >
            ›
          </button>
        </nav>

        {/* Tabs: Mês (faturas pagas / a pagar) x Cartões (faturas abertas) */}
        <div
          className="mt-4 flex gap-2"
          role="tablist"
          aria-label="Abas do controle financeiro"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "mes"}
            onClick={() => setTab("mes")}
            className={`flex-1 rounded-[var(--radius)] border px-3 py-2 text-sm font-medium ${
              tab === "mes"
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                : "border-[var(--border)] text-[var(--text)]"
            }`}
          >
            Mês
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "cartoes"}
            onClick={() => setTab("cartoes")}
            className={`flex-1 rounded-[var(--radius)] border px-3 py-2 text-sm font-medium ${
              tab === "cartoes"
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                : "border-[var(--border)] text-[var(--text)]"
            }`}
          >
            Cartões
          </button>
        </div>

        {seedNotice && (
          <p className="mt-4 text-center text-sm text-[var(--accent)]" role="status">
            {seedNotice}
          </p>
        )}
        {notice && tab === "cartoes" && (
          <p className="mt-4 text-center text-sm text-[var(--danger)]" role="alert">
            {notice}
          </p>
        )}

        {monthQuery.isPending && tab === "mes" && (
          <p className="py-16 text-center text-[var(--dim)]">Carregando…</p>
        )}
        {monthQuery.error && (
          <p className="py-16 text-center text-[var(--danger)]" role="alert">
            Não consegui carregar suas contas.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void monthQuery.refetch()}
            >
              Tentar de novo
            </button>
          </p>
        )}

        {tab === "mes" && data && summary && (
          <>
            {/* Hero: the month's result */}
            <section className="pt-8 text-center" aria-label="Resultado do mês">
              <p className="text-sm text-[var(--dim)]">
                Sobrou em {MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? ""}
              </p>
              <p
                className={`ledger money mt-1 text-5xl font-bold ${
                  summary.balance_cents < 0 ? "text-[var(--danger)]" : ""
                }`}
              >
                {fmtBRL(summary.balance_cents)}
              </p>
              <p className="mt-2 text-base">
                Falta pagar:{" "}
                <strong className="money text-[var(--amber)]">
                  {fmtBRL(summary.pending_expense_cents)}
                </strong>
                {summary.pending_count > 0 && (
                  <span className="text-[var(--dim)]">
                    {" "}
                    · {summary.pending_count}{" "}
                    {summary.pending_count === 1 ? "conta" : "contas"}
                    {summary.overdue_count > 0 && (
                      <span className="text-[var(--danger)]">
                        {" "}
                        · {summary.overdue_count} vencida
                        {summary.overdue_count === 1 ? "" : "s"}
                      </span>
                    )}
                  </span>
                )}
              </p>
            </section>

            {/* Totals strip */}
            <section
              className="mt-8 grid grid-cols-3 divide-x divide-[var(--border)] border-y border-[var(--border)] py-4 text-center"
              aria-label="Totais do mês"
            >
              <div>
                <p className="text-xs text-[var(--dim)]">Receitas</p>
                <p className="money mt-1 font-semibold text-[var(--accent)]">
                  {fmtBRL(summary.income_cents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--dim)]">Despesas</p>
                <p className="money mt-1 font-semibold">
                  {fmtBRL(summary.expense_cents)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[var(--dim)]">Já pago</p>
                <p className="money mt-1 font-semibold">
                  {fmtBRL(summary.paid_expense_cents)}
                </p>
              </div>
            </section>

            {notice && (
              <p className="mt-4 text-center text-sm text-[var(--danger)]" role="alert">
                {notice}
              </p>
            )}

            {/* Still to pay */}
            {(pendingMonth.length > 0 || carried.length > 0) && (
              <section className="mt-8" aria-label="Falta pagar">
                <h2 className="ledger text-lg font-semibold">Falta pagar</h2>
                <ul>
                  {pendingMonth.map((t) => (
                    <PendingRow
                      key={t.id}
                      t={t}
                      onPaid={(tx) =>
                        setStatus.mutate({ id: tx.id, status: "pago" })
                      }
                    />
                  ))}
                  {carried.map((t) => (
                    <PendingRow
                      key={t.id}
                      t={t}
                      carriedFrom={monthShort(t.date.slice(0, 7))}
                      onPaid={(tx) =>
                        setStatus.mutate({ id: tx.id, status: "pago" })
                      }
                    />
                  ))}
                </ul>
              </section>
            )}

            {/* New / edit form */}
            <div className="mt-8">
              {formOpen ? (
                <TransactionForm
                  key={editing?.id ?? "new"}
                  initial={editing}
                  accounts={accounts}
                  defaultDate={defaultDate}
                  saving={saveTx.isPending}
                  error={formError}
                  onSubmit={(values) => saveTx.mutate(values)}
                  onCancel={() => {
                    setFormOpen(false);
                    setEditing(null);
                  }}
                  onDelete={
                    editing ? () => deleteTx.mutate(editing.id) : undefined
                  }
                />
              ) : (
                <button
                  type="button"
                  onClick={openNew}
                  className="w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-medium text-[var(--accent-ink)]"
                >
                  + Novo lançamento
                </button>
              )}
            </div>

            {/* Month list */}
            <section className="mt-8" aria-label="Lançamentos do mês">
              <h2 className="ledger text-lg font-semibold">
                Lançamentos de {MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? ""}
              </h2>
              {data.transactions.length === 0 ? (
                <p className="mt-3 text-[var(--dim)]">
                  {hasAnything
                    ? "Nada lançado neste mês."
                    : "Nada por aqui ainda. Toque em “Novo lançamento” para registrar a primeira conta ou receita."}
                </p>
              ) : (
                <ul>
                  {data.transactions.map((t) => (
                    <TxRow
                      key={t.id}
                      t={t}
                      onToggleStatus={(tx) =>
                        setStatus.mutate({
                          id: tx.id,
                          status: tx.status === "pago" ? "pendente" : "pago",
                        })
                      }
                      onEdit={openEdit}
                    />
                  ))}
                </ul>
              )}
            </section>

            {/* Accounts */}
            <section className="mt-10" aria-label="Minhas contas">
              <h2 className="ledger text-lg font-semibold">Minhas contas</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Suas contas e cartões, para você marcar em qual conta cada
                lançamento entra ou sai.
              </p>
              {accounts.length === 0 ? (
                <p className="mt-3 text-[var(--dim)]">
                  Nenhuma conta cadastrada ainda.
                </p>
              ) : (
                <ul>
                  {accounts.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center gap-3 border-b border-[var(--border)] py-3 last:border-b-0"
                    >
                      <p className="flex-1 font-medium">{a.name}</p>
                      <p className="text-sm text-[var(--dim)]">
                        {ACCOUNT_KINDS.find((k) => k.value === a.kind)?.label}
                      </p>
                      <button
                        type="button"
                        aria-label={`Remover conta ${a.name}`}
                        onClick={() =>
                          confirmingDeleteAccount === a.id
                            ? deleteAccount.mutate(a.id)
                            : setConfirmingDeleteAccount(a.id)
                        }
                        className="rounded-[var(--radius)] border border-[var(--border)] px-3 py-2 text-sm text-[var(--danger)]"
                      >
                        {confirmingDeleteAccount === a.id
                          ? "Confirmar remoção"
                          : "Remover"}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="mt-4 flex flex-wrap items-end gap-2"
                onSubmit={(e: FormEvent) => {
                  e.preventDefault();
                  if (!accountName.trim()) {
                    setAccountError("Dê um nome para a conta (ex.: Conta principal).");
                    return;
                  }
                  setAccountError(null);
                  addAccount.mutate();
                }}
              >
                <div className="min-w-40 flex-1">
                  <label className="block text-sm font-medium" htmlFor="acc-name">
                    Nome da conta
                  </label>
                  <input
                    id="acc-name"
                    {...FIELDS.addAccount.name}
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder="Ex.: Conta principal, Cartão…"
                    className="mt-1 w-full rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium" htmlFor="acc-kind">
                    Tipo
                  </label>
                  <select
                    id="acc-kind"
                    value={accountKind}
                    onChange={(e) => setAccountKind(e.target.value as Account["kind"])}
                    className="mt-1 rounded-[var(--radius)] border border-[var(--border)] bg-transparent px-3 py-2 text-base"
                  >
                    {ACCOUNT_KINDS.map((k) => (
                      <option key={k.value} value={k.value}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={addAccount.isPending}
                  className="rounded-[var(--radius)] border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent)] disabled:opacity-50"
                >
                  Adicionar conta
                </button>
              </form>
              {accountError && (
                <p className="mt-2 text-sm text-[var(--danger)]" role="alert">
                  {accountError}
                </p>
              )}
            </section>

            <section className="mt-10 rounded-[var(--radius)] border border-[var(--border)] p-4" aria-label="Dados de exemplo">
              <h3 className="font-semibold">Dados de exemplo</h3>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Carrega receitas e custos fictícios (de{" "}
                <code>server/src/config.example.ts</code>) só para ver o app
                funcionando. Só funciona se o app estiver vazio — nunca apaga
                os seus dados.
              </p>
              <button
                type="button"
                onClick={() => seedMonth.mutate()}
                disabled={seedMonth.isPending}
                className="mt-3 rounded-[var(--radius)] border border-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent)] disabled:opacity-50"
              >
                {seedMonth.isPending ? "Carregando…" : "Usar dados de exemplo"}
              </button>
            </section>
          </>
        )}
        {tab === "cartoes" && (
          <>
            <section className="pt-8" aria-label="Faturas abertas">
              <h2 className="ledger text-lg font-semibold">Cartões — faturas abertas</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Aqui vai só o que você está gastando AGORA, na fatura aberta.
                O que você já pagou (fatura fechada do mês passado) fica na
                aba Mês — não mistura. Quando a fatura fechar e você pagar,
                ela entra na aba Mês como uma única despesa.
              </p>

              {cardsQuery.isPending && (
                <p className="py-8 text-center text-[var(--dim)]">Carregando…</p>
              )}
              {cardsQuery.error && (
                <p className="py-8 text-center text-[var(--danger)]" role="alert">
                  Não consegui carregar seus cartões.{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => void cardsQuery.refetch()}
                  >
                    Tentar de novo
                  </button>
                </p>
              )}

              {cards.length === 0 ? (
                <div className="mt-4 rounded-[var(--radius)] border border-[var(--border)] p-4">
                  <p className="text-[var(--dim)]">
                    Nenhum cartão cadastrado ainda. Cadastre o primeiro abaixo
                    ou carregue os cartões de exemplo para ver como funciona.
                  </p>
                  <button
                    type="button"
                    onClick={() => seedCards.mutate()}
                    disabled={seedCards.isPending}
                    className="mt-3 rounded-[var(--radius)] border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent)] disabled:opacity-50"
                  >
                    {seedCards.isPending ? "Carregando…" : "Usar cartões de exemplo"}
                  </button>
                </div>
              ) : (
                <ul className="mt-4 space-y-4">
                  {cards.map((card) => {
                    const isSelected = selectedCard?.id === card.id;
                    const invoice = isSelected
                      ? invoiceQuery.data
                      : null;
                    return (
                      <li
                        key={card.id}
                        className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedCardId(isSelected ? null : card.id)
                          }
                          className="w-full text-left"
                          aria-expanded={isSelected}
                        >
                          <p className="font-semibold">{card.name}</p>
                          <p className="money mt-1 text-2xl font-bold">
                            {fmtBRL(card.open_spent_cents)}
                          </p>
                          <p className="text-sm text-[var(--dim)]">
                            gasto na fatura aberta de{" "}
                            {monthLabel(card.open_invoice_month)}
                            {card.limit_cents > 0 ? (
                              <>
                                {" "}· limite {fmtBRL(card.limit_cents)} · ainda
                                sobra{" "}
                                <strong className="text-[var(--accent)]">
                                  {fmtBRL(card.available_cents ?? 0)}
                                </strong>{" "}
                                ({card.percent_used ?? 0}% usado)
                              </>
                            ) : (
                              " · sem limite definido"
                            )}
                          </p>
                          <p className="text-sm text-[var(--dim)]">
                            {card.closing_day != null
                              ? `Fecha dia ${card.closing_day}`
                              : "Sem dia de fechamento"}
                            {card.due_day != null
                              ? ` · vence dia ${card.due_day}`
                              : ""}
                          </p>
                          {card.limit_cents > 0 && (
                            <div
                              className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--border)]"
                              role="progressbar"
                              aria-valuenow={card.percent_used ?? 0}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <div
                                className="h-full bg-[var(--accent)]"
                                style={{
                                  width: `${Math.min(100, card.percent_used ?? 0)}%`,
                                }}
                              />
                            </div>
                          )}
                          <p className="mt-2 text-sm text-[var(--accent)] underline">
                            {isSelected ? "Fechar detalhes" : "Ver compras da fatura"}
                          </p>
                        </button>

                        {isSelected && (
                          <div className="mt-4 border-t border-[var(--border)] pt-4">
                            {invoiceQuery.isPending ? (
                              <p className="text-[var(--dim)]">Carregando compras…</p>
                            ) : invoice && invoice.purchases.length === 0 ? (
                              <p className="text-[var(--dim)]">
                                Nenhuma compra nesta fatura ainda.
                              </p>
                            ) : (
                              <ul>
                                {(invoice?.purchases ?? []).map((p: Purchase) => (
                                  <li
                                    key={p.id}
                                    className="flex items-center gap-3 border-b border-[var(--border)] py-2 last:border-b-0"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate font-medium">
                                        {p.description}
                                      </p>
                                      <p className="text-sm text-[var(--dim)]">
                                        {p.category} · dia {dayOf(p.date)}
                                      </p>
                                    </div>
                                    <p className="money font-semibold">
                                      {fmtBRL(p.amount_cents)}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() => deletePurchase.mutate(p.id)}
                                      aria-label={`Excluir ${p.description}`}
                                      className="rounded-[var(--radius)] border border-[var(--border)] px-2 py-1 text-sm text-[var(--danger)]"
                                    >
                                      Excluir
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {invoice && (
                              <p className="mt-3 text-right text-sm">
                                Total da fatura:{" "}
                                <strong className="money">
                                  {fmtBRL(invoice.total_cents)}
                                </strong>
                                {invoice.paid
                                  ? ` · paga em ${invoice.paid_date ?? ""}`
                                  : ""}
                              </p>
                            )}
                            {invoice && !invoice.paid && invoice.total_cents > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  confirmingPay === card.id
                                    ? payInvoice.mutate(card)
                                    : setConfirmingPay(card.id)
                                }
                                disabled={payInvoice.isPending}
                                className="mt-3 w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-ink)] disabled:opacity-50"
                              >
                                {confirmingPay === card.id
                                  ? "Toque de novo para confirmar o pagamento"
                                  : "Marcar esta fatura como paga"}
                              </button>
                            )}
                            <div className="mt-3 flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCard(card);
                                  setCardFormOpen(true);
                                }}
                                className="flex-1 rounded-[var(--radius)] border border-[var(--border)] px-3 py-2 text-sm"
                              >
                                Editar cartão
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCardId(card.id);
                                  setPurchaseFormOpen(true);
                                }}
                                className="flex-1 rounded-[var(--radius)] border border-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent)]"
                              >
                                + Lançar compra
                              </button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="mt-6">
                {purchaseFormOpen ? (
                  <PurchaseForm
                    cards={cards}
                    defaultCardId={selectedCardId ?? cards[0]?.id ?? null}
                    defaultDate={todayStr()}
                    saving={savePurchase.isPending}
                    error={purchaseError}
                    onSubmit={(values) => savePurchase.mutate(values)}
                    onCancel={() => setPurchaseFormOpen(false)}
                  />
                ) : (
                  cards.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPurchaseFormOpen(true)}
                      className="w-full rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-medium text-[var(--accent-ink)]"
                    >
                      + Lançar compra no cartão
                    </button>
                  )
                )}
              </div>

              <div className="mt-6">
                {cardFormOpen ? (
                  <CardForm
                    key={editingCard?.id ?? "new-card"}
                    initial={editingCard}
                    saving={saveCard.isPending}
                    error={cardError}
                    onSubmit={(values) => saveCard.mutate(values)}
                    onCancel={() => {
                      setCardFormOpen(false);
                      setEditingCard(null);
                    }}
                    onDelete={
                      editingCard ? () => deleteCard.mutate(editingCard.id) : undefined
                    }
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCard(null);
                      setCardFormOpen(true);
                    }}
                    className="w-full rounded-[var(--radius)] border border-[var(--accent)] px-4 py-3 font-medium text-[var(--accent)]"
                  >
                    + Cadastrar cartão
                  </button>
                )}
              </div>

              <section className="mt-10 rounded-[var(--radius)] border border-[var(--border)] p-4" aria-label="Começar do zero">
                <h3 className="font-semibold">Começar do zero</h3>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Apaga todos os lançamentos, contas e cartões — inclusive os
                  dados de exemplo — e deixa o app vazio para você começar com
                  os seus dados. Não dá para desfazer.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    confirmingClear ? clearAll.mutate() : setConfirmingClear(true)
                  }
                  disabled={clearAll.isPending}
                  className="mt-3 rounded-[var(--radius)] border border-[var(--danger)] px-4 py-2 text-sm text-[var(--danger)] disabled:opacity-50"
                >
                  {confirmingClear
                    ? "Toque de novo para apagar TUDO de vez"
                    : "Apagar tudo e começar do zero"}
                </button>
              </section>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
