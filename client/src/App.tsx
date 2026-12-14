import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CreditCard,
  Landmark,
  Monitor,
  Moon,
  Pencil,
  Plus,
  Settings,
  Sun,
  TrendingUp,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";
import { CardsView } from "./Cards";
import { ProjectionView } from "./Projection";
import {
  CategoryBadge,
  ghostBtnCls,
  iconBtnCls,
  inputCls,
  labelCls,
  panelCls,
  primaryBtnCls,
  useTheme,
  type ThemePref,
} from "./ui";
import {
  CATEGORIES,
  MONTH_NAMES,
  centsToInput,
  currentMonth,
  dayOf,
  fmtBRL,
  monthLabel,
  monthShort,
  parseBRLToCents,
  shiftMonth,
  todayStr,
} from "./finance";

const FIELDS = actionFields<typeof Actions>();

type MonthData = ApiResponse<typeof api, "getMonth">;
type Tx = MonthData["transactions"][number];
type Account = ApiResponse<typeof api, "listAccounts">["accounts"][number];
type Tab = "mes" | "cartoes" | "projecao";

const ACCOUNT_KINDS: Array<{ value: Account["kind"]; label: string }> = [
  { value: "banco", label: "Banco" },
  { value: "cartao", label: "Cartão" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "outro", label: "Outro" },
];

const TABS: Array<{ value: Tab; label: string; Icon: LucideIcon }> = [
  { value: "mes", label: "Mês", Icon: CalendarDays },
  { value: "cartoes", label: "Cartões", Icon: CreditCard },
  { value: "projecao", label: "Projeção", Icon: TrendingUp },
];

function isOverdue(t: Tx): boolean {
  return t.status === "pendente" && (t.due_date ?? t.date) < todayStr();
}

function statusWord(t: Tx): string {
  if (t.kind === "receita") return t.status === "pago" ? "Recebido" : "A receber";
  return t.status === "pago" ? "Pago" : "Falta pagar";
}

/* ---------------- Configuração de tema ---------------- */

const THEME_OPTIONS: Array<{
  value: ThemePref;
  label: string;
  hint: string;
  Icon: LucideIcon;
}> = [
  {
    value: "sistema",
    label: "Sistema",
    hint: "Acompanha o modo claro/escuro do aparelho",
    Icon: Monitor,
  },
  { value: "claro", label: "Claro", hint: "Sempre no perfil claro", Icon: Sun },
  { value: "escuro", label: "Escuro", hint: "Sempre no perfil escuro", Icon: Moon },
];

function ThemeSettings({
  pref,
  onChange,
  onClose,
}: {
  pref: ThemePref;
  onChange: (pref: ThemePref) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Configurações de tema"
      onClick={onClose}
    >
      <div
        className={`${panelCls} w-full max-w-md rounded-b-none p-5 pb-safe sm:rounded-b-3xl sm:pb-5`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Tema do app</h2>
            <p className="mt-0.5 text-sm text-[var(--dim)]">
              Escolha o perfil que fica melhor para você. A escolha fica
              guardada neste aparelho.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className={iconBtnCls}
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2" role="group" aria-label="Escolher o tema">
          {THEME_OPTIONS.map(({ value, label, Icon }) => {
            const selected = pref === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => onChange(value)}
                className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-4 text-sm font-semibold transition active:scale-[0.98] ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)]"
                }`}
              >
                <Icon size={22} />
                {label}
                {selected && (
                  <span className="flex items-center gap-1 text-xs font-medium">
                    <Check size={13} /> Atual
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-center text-sm text-[var(--dim)]">
          {THEME_OPTIONS.find((o) => o.value === pref)?.hint}
        </p>
      </div>
    </div>
  );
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
    <form onSubmit={handleSubmit} className={`${panelCls} p-5`}>
      <h2 className="text-base font-semibold">
        {initial ? "Editar lançamento" : "Novo lançamento"}
      </h2>

      <div
        className="mt-4 grid grid-cols-2 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1"
        role="group"
        aria-label="Tipo do lançamento"
      >
        <button
          type="button"
          aria-pressed={kind === "despesa"}
          onClick={() => setKind("despesa")}
          className={`rounded-[10px] px-3 py-2 text-sm font-semibold transition ${
            kind === "despesa"
              ? "bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)]"
              : "text-[var(--dim)]"
          }`}
        >
          Despesa
        </button>
        <button
          type="button"
          aria-pressed={kind === "receita"}
          onClick={() => setKind("receita")}
          className={`rounded-[10px] px-3 py-2 text-sm font-semibold transition ${
            kind === "receita"
              ? "bg-[var(--surface)] text-[var(--accent-strong)] shadow-[var(--shadow)]"
              : "text-[var(--dim)]"
          }`}
        >
          Receita
        </button>
      </div>

      <label className={`${labelCls} mt-4`} htmlFor="tx-desc">
        O que é?
      </label>
      <input
        id="tx-desc"
        {...FIELDS.addTransaction.description}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex.: Aluguel, Dentista, Salário…"
        className={inputCls}
      />

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="tx-amount">
            Valor (R$)
          </label>
          <input
            id="tx-amount"
            type="text"
            inputMode="decimal"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            placeholder="0,00"
            className={`money ${inputCls}`}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="tx-category">
            Categoria
          </label>
          <input
            id="tx-category"
            {...FIELDS.addTransaction.category}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            list="tx-categories"
            className={inputCls}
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
          <label className={labelCls} htmlFor="tx-date">
            Data
          </label>
          <input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="tx-due">
            Vencimento (se tiver)
          </label>
          <input
            id="tx-due"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="tx-account">
            Conta
          </label>
          <select
            id="tx-account"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className={inputCls}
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
          <span className={labelCls}>Situação</span>
          <div
            className="mt-1.5 grid grid-cols-2 gap-1 rounded-[var(--radius)] bg-[var(--surface-2)] p-1"
            role="group"
            aria-label="Situação do lançamento"
          >
            <button
              type="button"
              aria-pressed={status === "pendente"}
              onClick={() => setStatus("pendente")}
              className={`rounded-[10px] px-2 py-2 text-sm font-semibold transition ${
                status === "pendente"
                  ? "bg-[var(--amber-soft)] text-[var(--amber)]"
                  : "text-[var(--dim)]"
              }`}
            >
              Falta pagar
            </button>
            <button
              type="button"
              aria-pressed={status === "pago"}
              onClick={() => setStatus("pago")}
              className={`rounded-[10px] px-2 py-2 text-sm font-semibold transition ${
                status === "pago"
                  ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                  : "text-[var(--dim)]"
              }`}
            >
              Pago
            </button>
          </div>
        </div>
      </div>

      <label className={`${labelCls} mt-4`} htmlFor="tx-notes">
        Anotação (opcional)
      </label>
      <input
        id="tx-notes"
        {...FIELDS.addTransaction.notes}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Ex.: dividido com outra pessoa"
        className={inputCls}
      />

      <label className="mt-4 flex min-h-9 items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={recurring}
          onChange={(e) => setRecurring(e.target.checked)}
          className="h-5 w-5 accent-[var(--accent)]"
        />
        Repete todo mês (conta fixa)
      </label>

      {shownError && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {shownError}
        </p>
      )}

      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={saving} className={`flex-1 ${primaryBtnCls}`}>
          {saving ? "Salvando…" : initial ? "Salvar alterações" : "Adicionar"}
        </button>
        <button type="button" onClick={onCancel} className={ghostBtnCls}>
          Cancelar
        </button>
      </div>

      {initial && onDelete && (
        <button
          type="button"
          onClick={() => (confirmingDelete ? onDelete() : setConfirmingDelete(true))}
          className="mt-3 w-full rounded-[var(--radius)] border border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2.5 text-sm font-medium text-[var(--danger)]"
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
    <li className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
      <CategoryBadge category={t.category} kind={t.kind} />
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{t.description}</p>
        <p className="text-sm text-[var(--dim)]">
          {overdue ? (
            <span className="font-medium text-[var(--danger)]">
              Venceu dia {dayOf(due)}
            </span>
          ) : (
            <>Vence dia {dayOf(due)}</>
          )}
          {carriedFrom ? <> · de {carriedFrom}</> : null}
          {t.account_name ? <> · {t.account_name}</> : null}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="money text-base font-bold text-[var(--amber)]">
          {fmtBRL(t.amount_cents)}
        </p>
        <button
          type="button"
          onClick={() => onPaid(t)}
          aria-label={`Marcar ${t.description} como pago`}
          className="mt-1 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--on-accent)] transition hover:bg-[var(--accent-strong)] active:scale-95"
        >
          <Check size={14} /> Paguei
        </button>
      </div>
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
    <li className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
      <CategoryBadge category={t.category} kind={t.kind} />
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{t.description}</p>
        <p className="text-sm text-[var(--dim)]">
          {t.category} · dia {dayOf(t.date)}
          {t.due_date && t.due_date !== t.date
            ? ` · vence dia ${dayOf(t.due_date)}`
            : ""}
          {t.account_name ? ` · ${t.account_name}` : ""}
          {t.recurring ? " · todo mês" : ""}
        </p>
        {t.notes && <p className="text-sm text-[var(--dim)]">{t.notes}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p
          className={`money text-base font-bold ${
            t.kind === "receita" ? "text-[var(--accent-strong)]" : ""
          }`}
        >
          {t.kind === "receita" ? "+" : "−"} {fmtBRL(t.amount_cents)}
        </p>
        <button
          type="button"
          onClick={() => onToggleStatus(t)}
          aria-label={`${t.description}: ${statusWord(t)}. Toque para mudar.`}
          className={`mt-1 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition active:scale-95 ${
            paid
              ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
              : "bg-[var(--amber-soft)] text-[var(--amber)]"
          }`}
        >
          {paid && <Check size={12} />}
          {statusWord(t)}
        </button>
      </div>
      <button
        type="button"
        onClick={() => onEdit(t)}
        aria-label={`Editar ${t.description}`}
        className={iconBtnCls}
      >
        <Pencil size={16} />
      </button>
    </li>
  );
}

/* ---------------- App ---------------- */

export function App() {
  const queryClient = useQueryClient();
  const theme = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("mes");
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
  const monthName = MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? "";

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
    <div className="theme-fade min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Header da plataforma: marca, navegação (desktop) e tema sempre à mão */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/85 pt-safe backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--on-accent)]"
          >
            <Wallet size={20} />
          </span>
          <p className="min-w-0 flex-1 truncate text-base font-bold tracking-tight sm:flex-none">
            Controle Financeiro
          </p>

          <nav
            className="mx-auto hidden items-center gap-1 rounded-full bg-[var(--surface-2)] p-1 md:flex"
            aria-label="Escolher a aba"
          >
            {TABS.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition ${
                  tab === value
                    ? "bg-[var(--surface)] text-[var(--accent-strong)] shadow-[var(--shadow)]"
                    : "text-[var(--dim)] hover:text-[var(--text)]"
                }`}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
            <button
              type="button"
              onClick={theme.toggle}
              aria-label={
                theme.dark ? "Mudar para o tema claro" : "Mudar para o tema escuro"
              }
              title={theme.dark ? "Tema claro" : "Tema escuro"}
              className={iconBtnCls}
            >
              {theme.dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Configurações de tema"
              title="Configurações de tema"
              className={iconBtnCls}
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-28 sm:px-6 md:pb-14">
        {tab === "cartoes" ? (
          <CardsView />
        ) : tab === "projecao" ? (
          <ProjectionView />
        ) : (
          <>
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
                {/* Hero: resultado do mês, estilo cartão de banco */}
                <section
                  aria-label="Resultado do mês"
                  className="overflow-hidden rounded-[28px] text-[var(--hero-ink)] shadow-[var(--shadow-lg)]"
                  style={{
                    background:
                      "linear-gradient(130deg, var(--hero-from), var(--hero-to))",
                  }}
                >
                  <div className="p-5 sm:p-7">
                    <nav
                      className="flex items-center justify-between gap-3"
                      aria-label="Escolher o mês"
                    >
                      <button
                        type="button"
                        onClick={() => setMonth(shiftMonth(month, -1))}
                        aria-label="Mês anterior"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95"
                      >
                        <ChevronLeft size={20} />
                      </button>
                      <div className="text-center">
                        <p className="text-base font-semibold [&::first-letter]:uppercase sm:text-lg">
                          {monthLabel(month)}
                        </p>
                        {month !== currentMonth() && (
                          <button
                            type="button"
                            onClick={() => setMonth(currentMonth())}
                            className="text-sm text-white/85 underline"
                          >
                            Voltar para este mês
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setMonth(shiftMonth(month, 1))}
                        aria-label="Próximo mês"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95"
                      >
                        <ChevronRight size={20} />
                      </button>
                    </nav>

                    <p className="mt-6 text-sm text-white/80">
                      Sobrou em {monthName}
                    </p>
                    <p
                      className={`money mt-1 text-4xl font-bold tracking-tight sm:text-5xl ${
                        summary.balance_cents < 0 ? "text-[#ffd9d2]" : ""
                      }`}
                    >
                      {fmtBRL(summary.balance_cents)}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm">
                        Falta pagar
                        <strong className="money">
                          {fmtBRL(summary.pending_expense_cents)}
                        </strong>
                      </span>
                      {summary.pending_count > 0 && (
                        <span className="inline-flex items-center rounded-full bg-white/15 px-3 py-1.5 text-sm">
                          {summary.pending_count}{" "}
                          {summary.pending_count === 1 ? "conta" : "contas"}
                        </span>
                      )}
                      {summary.overdue_count > 0 && (
                        <span className="inline-flex items-center rounded-full bg-[#bc3327] px-3 py-1.5 text-sm font-semibold">
                          {summary.overdue_count} vencida
                          {summary.overdue_count === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>
                </section>

                {/* Totais do mês */}
                <section
                  className="mt-4 grid grid-cols-3 gap-2 sm:gap-4"
                  aria-label="Totais do mês"
                >
                  {[
                    {
                      label: "Receitas",
                      value: summary.income_cents,
                      Icon: ArrowDownLeft,
                      color: "#0c7a4b",
                    },
                    {
                      label: "Despesas",
                      value: summary.expense_cents,
                      Icon: ArrowUpRight,
                      color: "#bc3327",
                    },
                    {
                      label: "Já pago",
                      value: summary.paid_expense_cents,
                      Icon: CircleCheck,
                      color: "#2563eb",
                    },
                  ].map(({ label, value, Icon, color }) => (
                    <div key={label} className={`${panelCls} p-3 sm:p-5`}>
                      <span
                        aria-hidden="true"
                        className="flex h-9 w-9 items-center justify-center rounded-xl"
                        style={{
                          color,
                          backgroundColor: `color-mix(in srgb, ${color} 13%, transparent)`,
                        }}
                      >
                        <Icon size={18} />
                      </span>
                      <p className="mt-2.5 text-xs font-medium text-[var(--dim)] sm:text-sm">
                        {label}
                      </p>
                      <p className="money mt-0.5 text-[13px] font-bold whitespace-nowrap sm:text-xl">
                        {fmtBRL(value)}
                      </p>
                    </div>
                  ))}
                </section>

                {notice && (
                  <p className="mt-4 text-center text-sm text-[var(--danger)]" role="alert">
                    {notice}
                  </p>
                )}

                <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
                  {/* Novo lançamento / formulário */}
                  <div className="lg:col-start-2 lg:row-start-1">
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
                        className={`flex w-full items-center justify-center gap-2 ${primaryBtnCls} py-3.5 text-base`}
                      >
                        <Plus size={19} /> Novo lançamento
                      </button>
                    )}
                  </div>

                  {/* Coluna principal: falta pagar + lançamentos */}
                  <div className="space-y-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
                    {(pendingMonth.length > 0 || carried.length > 0) && (
                      <section className={panelCls} aria-label="Falta pagar">
                        <h2 className="px-4 pt-5 text-base font-semibold sm:px-5">
                          Falta pagar
                        </h2>
                        <ul className="mt-1 divide-y divide-[var(--border)] pb-2">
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

                    <section className={panelCls} aria-label="Lançamentos do mês">
                      <h2 className="px-4 pt-5 text-base font-semibold sm:px-5">
                        Lançamentos de {monthName}
                      </h2>
                      {data.transactions.length === 0 ? (
                        <p className="px-4 pt-2 pb-5 text-[var(--dim)] sm:px-5">
                          {hasAnything
                            ? "Nada lançado neste mês."
                            : "Nada por aqui ainda. Toque em “Novo lançamento” para registrar a primeira conta ou receita."}
                        </p>
                      ) : (
                        <ul className="mt-1 divide-y divide-[var(--border)] pb-2">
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
                  </div>

                  {/* Contas */}
                  <section
                    className={`${panelCls} p-5 lg:col-start-2 lg:row-start-2`}
                    aria-label="Minhas contas"
                  >
                    <h2 className="flex items-center gap-2 text-base font-semibold">
                      <Landmark size={18} className="text-[var(--accent)]" />
                      Minhas contas
                    </h2>
                    <p className="mt-1 text-sm text-[var(--dim)]">
                      Suas contas e cartões, para você marcar em qual conta cada
                      lançamento entra ou sai.
                    </p>
                    {accounts.length === 0 ? (
                      <p className="mt-3 text-[var(--dim)]">
                        Nenhuma conta cadastrada ainda.
                      </p>
                    ) : (
                      <ul className="mt-2 divide-y divide-[var(--border)]">
                        {accounts.map((a) => (
                          <li key={a.id} className="flex items-center gap-3 py-3">
                            <p className="min-w-0 flex-1 font-medium break-words">
                              {a.name}
                            </p>
                            <span className="rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-xs font-medium text-[var(--dim)]">
                              {ACCOUNT_KINDS.find((k) => k.value === a.kind)?.label}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remover conta ${a.name}`}
                              onClick={() =>
                                confirmingDeleteAccount === a.id
                                  ? deleteAccount.mutate(a.id)
                                  : setConfirmingDeleteAccount(a.id)
                              }
                              className={`rounded-full px-3 py-1.5 text-sm font-medium transition active:scale-95 ${
                                confirmingDeleteAccount === a.id
                                  ? "bg-[var(--danger)] text-white"
                                  : "bg-[var(--danger-soft)] text-[var(--danger)]"
                              }`}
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
                      className="mt-4 space-y-3"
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
                      <div>
                        <label className={labelCls} htmlFor="acc-name">
                          Nome da conta
                        </label>
                        <input
                          id="acc-name"
                          {...FIELDS.addAccount.name}
                          value={accountName}
                          onChange={(e) => setAccountName(e.target.value)}
                          placeholder="Ex.: Conta principal, Cartão…"
                          className={inputCls}
                        />
                      </div>
                      <div className="flex items-end gap-2">
                        <div className="flex-1">
                          <label className={labelCls} htmlFor="acc-kind">
                            Tipo
                          </label>
                          <select
                            id="acc-kind"
                            value={accountKind}
                            onChange={(e) => setAccountKind(e.target.value as Account["kind"])}
                            className={inputCls}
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
                          className="rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-2.5 font-semibold text-[var(--accent-strong)] transition active:scale-[0.99] disabled:opacity-50"
                        >
                          Adicionar conta
                        </button>
                      </div>
                    </form>
                    {accountError && (
                      <p className="mt-2 text-sm text-[var(--danger)]" role="alert">
                        {accountError}
                      </p>
                    )}
                  </section>
                </div>
              </>
            )}
          </>
        )}
      </main>

      {/* Navegação inferior no celular, padrão de app de banco */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/92 pb-safe backdrop-blur-md md:hidden"
        aria-label="Escolher a aba"
      >
        <div className="mx-auto grid max-w-md grid-cols-3 px-2">
          {TABS.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
              className={`flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold transition ${
                tab === value ? "text-[var(--accent-strong)]" : "text-[var(--dim)]"
              }`}
            >
              <span
                className={`flex h-8 w-14 items-center justify-center rounded-full transition ${
                  tab === value ? "bg-[var(--accent-soft)]" : ""
                }`}
              >
                <Icon size={20} />
              </span>
              {label}
            </button>
          ))}
        </div>
      </nav>

      {settingsOpen && (
        <ThemeSettings
          pref={theme.pref}
          onChange={theme.setPref}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
