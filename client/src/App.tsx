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

        {monthQuery.isPending && (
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

        {data && summary && (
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
          </>
        )}
      </main>
    </div>
  );
}
