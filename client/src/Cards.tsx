// Aba Cartões: controle das FATURAS ABERTAS de cada cartão de crédito.
//
// Conceito: o que se paga num mês é a fatura FECHADA do consumo do mês
// anterior — isso mora na aba Mês, como despesa. Aqui ficam as compras
// do ciclo atual, somando na fatura aberta: quanto já foi gasto, qual o
// limite, quanto ainda sobra. Quando a fatura fecha e é paga,
// o pagamento é lançado na aba Mês e a fatura é marcada como paga aqui —
// as compras nunca viram despesas do mês, para não contar duas vezes.

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Pencil,
  Plus,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";
import {
  CategoryBadge,
  ghostBtnCls,
  iconBtnCls,
  inputCls,
  labelCls,
  outlineAccentBtnCls,
  panelCls,
  primaryBtnCls,
} from "./ui";
import {
  CATEGORIES,
  centsToInput,
  dayOf,
  fmtBRL,
  monthLabel,
  monthShort,
  parseBRLToCents,
  shiftMonth,
  todayStr,
} from "./finance";

const FIELDS = actionFields<typeof Actions>();

type Card = ApiResponse<typeof api, "listCards">["cards"][number];
type Purchase = ApiResponse<typeof api, "getCardInvoice">["purchases"][number];
type Account = ApiResponse<typeof api, "listAccounts">["accounts"][number];

type CardFormValues = {
  name: string;
  limit_cents: number;
  closing_day: number | null;
  due_day: number | null;
};

type PurchaseFormValues = {
  description: string;
  amount_cents: number;
  date: string;
  category: string;
  notes: string | null;
};

/* Gradientes dos cartões, um por cartão, para reconhecer de relance. */
const CARD_GRADIENTS = [
  "linear-gradient(130deg, #0a4a2e, #0e8a56)",
  "linear-gradient(130deg, #1e3a5f, #2563eb)",
  "linear-gradient(130deg, #3b2358, #7c3aed)",
  "linear-gradient(130deg, #4a2c14, #b45309)",
  "linear-gradient(130deg, #123c3a, #0f766e)",
  "linear-gradient(130deg, #3f3f46, #18181b)",
];

/* ---------------- Card form (add / edit) ---------------- */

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
  onSubmit: (values: CardFormValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [limitText, setLimitText] = useState(
    initial && initial.limit_cents > 0 ? centsToInput(initial.limit_cents) : "",
  );
  const [closingDay, setClosingDay] = useState(
    initial?.closing_day != null ? String(initial.closing_day) : "",
  );
  const [dueDay, setDueDay] = useState(
    initial?.due_day != null ? String(initial.due_day) : "",
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function parseDay(raw: string): number | null | "invalid" {
    if (!raw.trim()) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 31) return "invalid";
    return n;
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setLocalError("Dê um nome para o cartão (ex.: Cartão do banco A).");
      return;
    }
    let limitCents = 0;
    if (limitText.trim()) {
      const parsed = parseBRLToCents(limitText);
      if (parsed == null) {
        setLocalError("Confira o limite — use algo como 5000 ou 5.000,00.");
        return;
      }
      limitCents = parsed;
    }
    const closing = parseDay(closingDay);
    const due = parseDay(dueDay);
    if (closing === "invalid" || due === "invalid") {
      setLocalError("O dia de fechamento e o de vencimento vão de 1 a 31.");
      return;
    }
    setLocalError(null);
    onSubmit({
      name: name.trim(),
      limit_cents: limitCents,
      closing_day: closing,
      due_day: due,
    });
  }

  const shownError = localError ?? error;

  return (
    <form onSubmit={handleSubmit} className={`${panelCls} p-5`}>
      <h3 className="text-base font-semibold">
        {initial ? "Editar cartão" : "Novo cartão"}
      </h3>

      <label className={`${labelCls} mt-4`} htmlFor="card-name">
        Nome do cartão
      </label>
      <input
        id="card-name"
        {...FIELDS.addCard.name}
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Ex.: Cartão do banco A, Cartão virtual…"
        className={inputCls}
      />

      <div className="mt-4">
        <label className={labelCls} htmlFor="card-limit">
          Limite (R$)
        </label>
        <input
          id="card-limit"
          type="text"
          inputMode="decimal"
          value={limitText}
          onChange={(e) => setLimitText(e.target.value)}
          placeholder="Ex.: 5.000,00"
          className={`money ${inputCls}`}
        />
        <p className="mt-1.5 text-sm text-[var(--dim)]">
          É com o limite que a gente calcula quanto ainda sobra na fatura
          aberta.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="card-closing">
            Dia que a fatura fecha
          </label>
          <input
            id="card-closing"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            value={closingDay}
            onChange={(e) => setClosingDay(e.target.value)}
            placeholder="Ex.: 25"
            className={inputCls}
          />
          <p className="mt-1.5 text-sm text-[var(--dim)]">
            Compra depois desse dia cai na fatura do mês seguinte.
          </p>
        </div>
        <div>
          <label className={labelCls} htmlFor="card-due">
            Dia do vencimento
          </label>
          <input
            id="card-due"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            value={dueDay}
            onChange={(e) => setDueDay(e.target.value)}
            placeholder="Ex.: 5"
            className={inputCls}
          />
        </div>
      </div>

      {shownError && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {shownError}
        </p>
      )}

      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={saving} className={`flex-1 ${primaryBtnCls}`}>
          {saving ? "Salvando…" : initial ? "Salvar alterações" : "Adicionar cartão"}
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
            ? "Toque de novo para excluir o cartão e as compras dele"
            : "Excluir cartão"}
        </button>
      )}
    </form>
  );
}

/* ---------------- Purchase form (add / edit) ---------------- */

function PurchaseForm({
  initial,
  saving,
  error,
  onSubmit,
  onCancel,
  onDelete,
}: {
  initial: Purchase | null;
  saving: boolean;
  error: string | null;
  onSubmit: (values: PurchaseFormValues) => void;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amountText, setAmountText] = useState(
    initial ? centsToInput(initial.amount_cents) : "",
  );
  const [date, setDate] = useState(initial?.date ?? todayStr());
  const [category, setCategory] = useState(initial?.category ?? "Outros");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!description.trim()) {
      setLocalError("Escreva o que foi a compra (ex.: Mercado).");
      return;
    }
    const cents = parseBRLToCents(amountText);
    if (cents == null) {
      setLocalError("Confira o valor — use algo como 250 ou 1.250,90.");
      return;
    }
    if (!date) {
      setLocalError("Escolha a data da compra.");
      return;
    }
    setLocalError(null);
    onSubmit({
      description: description.trim(),
      amount_cents: cents,
      date,
      category: category.trim() || "Outros",
      notes: notes.trim() ? notes.trim() : null,
    });
  }

  const shownError = localError ?? error;

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface-2)] p-5"
    >
      <h3 className="text-base font-semibold">
        {initial ? "Editar compra" : "Nova compra"}
      </h3>

      <label className={`${labelCls} mt-4`} htmlFor="purchase-desc">
        O que você comprou?
      </label>
      <input
        id="purchase-desc"
        {...FIELDS.addCardPurchase.description}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Ex.: Mercado, Uber, iFood…"
        className={inputCls}
      />

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="purchase-amount">
            Valor (R$)
          </label>
          <input
            id="purchase-amount"
            type="text"
            inputMode="decimal"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            placeholder="0,00"
            className={`money ${inputCls}`}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="purchase-date">
            Data da compra
          </label>
          <input
            id="purchase-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      <div className="mt-4">
        <label className={labelCls} htmlFor="purchase-category">
          Categoria
        </label>
        <input
          id="purchase-category"
          {...FIELDS.addCardPurchase.category}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          list="purchase-categories"
          className={inputCls}
        />
        <datalist id="purchase-categories">
          {CATEGORIES.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>

      <label className={`${labelCls} mt-4`} htmlFor="purchase-notes">
        Anotação (opcional)
      </label>
      <input
        id="purchase-notes"
        {...FIELDS.addCardPurchase.notes}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        className={inputCls}
      />

      {shownError && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {shownError}
        </p>
      )}

      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={saving} className={`flex-1 ${primaryBtnCls}`}>
          {saving ? "Salvando…" : initial ? "Salvar alterações" : "Lançar na fatura aberta"}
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
            : "Excluir compra"}
        </button>
      )}
    </form>
  );
}

/* ---------------- Pay invoice form ---------------- */

function PayInvoiceForm({
  total,
  accounts,
  saving,
  error,
  onConfirm,
  onCancel,
}: {
  total: number;
  accounts: Account[];
  saving: boolean;
  error: string | null;
  onConfirm: (date: string, accountId: number | null) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(todayStr());
  const [accountId, setAccountId] = useState("");

  return (
    <form
      className="rounded-3xl border border-[var(--border)] bg-[var(--surface-2)] p-5"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onConfirm(date, accountId ? Number(accountId) : null);
      }}
    >
      <p className="text-sm">
        Pagar a fatura de{" "}
        <strong className="money">{fmtBRL(total)}</strong>. O pagamento entra
        na aba Mês como despesa paga, na data abaixo — é lá que ele conta no
        seu resultado do mês. As compras continuam aqui, nesta fatura.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="pay-date">
            Data do pagamento
          </label>
          <input
            id="pay-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls} htmlFor="pay-account">
            Saiu de qual conta?
          </label>
          <select
            id="pay-account"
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
      </div>
      {error && (
        <p className="mt-3 text-sm text-[var(--danger)]" role="alert">
          {error}
        </p>
      )}
      <div className="mt-5 flex gap-2">
        <button type="submit" disabled={saving} className={`flex-1 ${primaryBtnCls}`}>
          {saving ? "Registrando…" : "Confirmar pagamento"}
        </button>
        <button type="button" onClick={onCancel} className={ghostBtnCls}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* ---------------- One card: open invoice, limit, purchases ---------------- */

function CardSection({
  card,
  accounts,
  index,
}: {
  card: Card;
  accounts: Account[];
  index: number;
}) {
  const queryClient = useQueryClient();
  const [viewMonth, setViewMonth] = useState<string | null>(null);
  const month = viewMonth ?? card.open_invoice_month;
  const [purchaseFormOpen, setPurchaseFormOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null);
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const invoiceQuery = useQuery({
    queryKey: ["invoice", card.id, month],
    queryFn: () => api.getCardInvoice({ card_id: card.id, invoice_month: month }),
  });
  const invoice = invoiceQuery.data;
  const total = invoice?.total_cents ?? 0;
  const paid = invoice?.paid ?? false;
  const isOpen = month === card.open_invoice_month;
  const statusLabel = paid
    ? "Paga"
    : isOpen || month > card.open_invoice_month
      ? "Aberta"
      : "Fechada — falta pagar";

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["cards"] });
    void queryClient.invalidateQueries({ queryKey: ["invoice"] });
    void queryClient.invalidateQueries({ queryKey: ["month"] });
  };

  const savePurchase = useMutation({
    mutationFn: async (values: PurchaseFormValues) =>
      editingPurchase
        ? await api.updateCardPurchase({ id: editingPurchase.id, ...values })
        : await api.addCardPurchase({ card_id: card.id, ...values }),
    onSuccess: (result) => {
      invalidate();
      setPurchaseFormOpen(false);
      setEditingPurchase(null);
      setPurchaseError(null);
      if (!editingPurchase && "invoice_month" in result) {
        setViewMonth(result.invoice_month);
        if (result.invoice_month !== month) {
          setNotice(
            `Essa compra caiu na fatura de ${monthShort(result.invoice_month)} — já mudei a visão para ela.`,
          );
        }
      }
    },
    onError: (error) => setPurchaseError(error.message),
  });

  const deletePurchase = useMutation({
    mutationFn: async (id: number) => await api.deleteCardPurchase({ id }),
    onSuccess: () => {
      invalidate();
      setPurchaseFormOpen(false);
      setEditingPurchase(null);
    },
    onError: (error) => setPurchaseError(error.message),
  });

  const saveCard = useMutation({
    mutationFn: async (values: CardFormValues) =>
      await api.updateCard({ id: card.id, ...values }),
    onSuccess: () => {
      invalidate();
      setEditingCard(false);
      setCardError(null);
    },
    onError: (error) => setCardError(error.message),
  });

  const deleteCard = useMutation({
    mutationFn: async () => await api.deleteCard({ id: card.id }),
    onSuccess: invalidate,
    onError: (error) => setCardError(error.message),
  });

  const payInvoice = useMutation({
    mutationFn: async (args: { date: string; account_id: number | null }) =>
      await api.payInvoice({
        card_id: card.id,
        invoice_month: month,
        date: args.date,
        account_id: args.account_id,
      }),
    onSuccess: () => {
      invalidate();
      setPayOpen(false);
      setPayError(null);
      setNotice(
        "Fatura paga. O pagamento já aparece na aba Mês, como despesa paga.",
      );
    },
    onError: (error) => setPayError(error.message),
  });

  const percent = card.percent_used ?? 0;
  const barColor =
    percent >= 90
      ? "var(--danger)"
      : percent >= 75
        ? "var(--amber)"
        : "var(--accent)";
  const gradient = CARD_GRADIENTS[index % CARD_GRADIENTS.length];

  if (editingCard) {
    return (
      <section aria-label={`Cartão ${card.name}`}>
        <CardForm
          initial={card}
          saving={saveCard.isPending}
          error={cardError}
          onSubmit={(values) => saveCard.mutate(values)}
          onCancel={() => setEditingCard(false)}
          onDelete={() => deleteCard.mutate()}
        />
      </section>
    );
  }

  return (
    <section
      className={`${panelCls} overflow-hidden`}
      aria-label={`Cartão ${card.name}`}
    >
      {/* Visual do cartão */}
      <div className="p-5 text-white" style={{ background: gradient }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-bold tracking-tight">
              {card.name}
            </h3>
            <p className="mt-0.5 text-sm text-white/80">
              {card.closing_day
                ? `Fecha dia ${card.closing_day}`
                : "Fecha no fim do mês"}
              {card.due_day ? ` · Vence dia ${card.due_day}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <CreditCard size={26} aria-hidden="true" className="text-white/85" />
            <button
              type="button"
              onClick={() => {
                setCardError(null);
                setEditingCard(true);
              }}
              aria-label={`Editar cartão ${card.name}`}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25 active:scale-95"
            >
              <Pencil size={15} />
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-white/75 uppercase">
              Fatura aberta
            </p>
            <p className="money mt-0.5 text-3xl font-bold tracking-tight">
              {fmtBRL(card.open_spent_cents)}
            </p>
          </div>
          {card.limit_cents > 0 && (
            <div className="text-right">
              <p className="text-xs font-medium tracking-wide text-white/75 uppercase">
                Ainda sobra
              </p>
              <p className="money mt-0.5 text-xl font-bold">
                {fmtBRL(card.available_cents ?? 0)}
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="p-5">
        {/* Limite — sempre sobre a fatura ABERTA */}
        {card.limit_cents > 0 ? (
          <div>
            <div
              className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
              role="progressbar"
              aria-label={`Limite usado do ${card.name}`}
              aria-valuenow={Math.round(percent)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, percent)}%`,
                  backgroundColor: barColor,
                }}
              />
            </div>
            <p className="mt-2 text-sm text-[var(--dim)]">
              Limite{" "}
              <strong className="money text-[var(--text)]">
                {fmtBRL(card.limit_cents)}
              </strong>
              {" · "}
              {percent.toLocaleString("pt-BR")}% usado na fatura aberta
            </p>
          </div>
        ) : (
          <p className="text-sm text-[var(--dim)]">
            Limite não informado — toque no lápis do cartão e coloque o limite
            para ver quanto ainda sobra.
          </p>
        )}

        {/* Navegação entre faturas */}
        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setViewMonth(shiftMonth(month, -1))}
            aria-label="Fatura anterior"
            className={iconBtnCls}
          >
            <ChevronLeft size={18} />
          </button>
          <div className="min-w-0 text-center">
            <p className="font-semibold [&::first-letter]:uppercase">
              Fatura de {monthLabel(month)}
            </p>
            <p className="mt-1">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  paid
                    ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : statusLabel === "Aberta"
                      ? "bg-[var(--amber-soft)] text-[var(--amber)]"
                      : "bg-[var(--danger-soft)] text-[var(--danger)]"
                }`}
              >
                {paid && <Check size={12} />}
                {statusLabel}
                {paid && invoice?.paid_date
                  ? ` em ${dayOf(invoice.paid_date)}/${invoice.paid_date.slice(5, 7)}/${invoice.paid_date.slice(0, 4)}`
                  : ""}
              </span>
            </p>
            {!isOpen && (
              <button
                type="button"
                onClick={() => setViewMonth(null)}
                className="mt-1 text-sm font-medium text-[var(--accent-strong)] underline"
              >
                Voltar para a fatura aberta
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setViewMonth(shiftMonth(month, 1))}
            aria-label="Próxima fatura"
            className={iconBtnCls}
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <p className="mt-4 text-center">
          <span className="text-sm text-[var(--dim)]">Total desta fatura </span>
          <span className="money text-2xl font-bold">{fmtBRL(total)}</span>
          {invoice && invoice.purchases.length > 0 && (
            <span className="text-sm text-[var(--dim)]">
              {" "}
              · {invoice.purchases.length}{" "}
              {invoice.purchases.length === 1 ? "compra" : "compras"}
            </span>
          )}
        </p>

        {notice && (
          <p className="mt-3 rounded-2xl bg-[var(--accent-soft)] px-4 py-2.5 text-center text-sm font-medium text-[var(--accent-strong)]">
            {notice}
          </p>
        )}

        {/* Pagar esta fatura */}
        {!paid && total > 0 && (
          <div className="mt-4">
            {payOpen ? (
              <PayInvoiceForm
                total={total}
                accounts={accounts}
                saving={payInvoice.isPending}
                error={payError}
                onConfirm={(date, accountId) =>
                  payInvoice.mutate({ date, account_id: accountId })
                }
                onCancel={() => setPayOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPayError(null);
                  setPayOpen(true);
                }}
                className={`flex w-full items-center justify-center gap-2 ${outlineAccentBtnCls}`}
              >
                <Check size={17} /> Paguei esta fatura
              </button>
            )}
          </div>
        )}

        {/* Compras da fatura em exibição */}
        {invoiceQuery.isPending && (
          <p className="py-6 text-center text-[var(--dim)]">Carregando…</p>
        )}
        {invoiceQuery.error && (
          <p className="py-6 text-center text-[var(--danger)]" role="alert">
            Não consegui carregar esta fatura.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => void invoiceQuery.refetch()}
            >
              Tentar de novo
            </button>
          </p>
        )}
        {invoice && (
          <>
            {invoice.purchases.length === 0 ? (
              <p className="mt-4 text-[var(--dim)]">
                {isOpen
                  ? "Nenhuma compra nesta fatura ainda. Lançou algo no cartão? Toque em “Lançar compra”."
                  : "Nenhuma compra nesta fatura."}
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-[var(--border)]">
                {invoice.purchases.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-3">
                    <CategoryBadge category={p.category} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium break-words">{p.description}</p>
                      <p className="text-sm text-[var(--dim)]">
                        {p.category} · dia {dayOf(p.date)}
                        {p.notes ? ` · ${p.notes}` : ""}
                      </p>
                    </div>
                    <p className="money shrink-0 text-base font-bold">
                      {fmtBRL(p.amount_cents)}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPurchase(p);
                        setPurchaseError(null);
                        setPurchaseFormOpen(true);
                      }}
                      aria-label={`Editar compra ${p.description}`}
                      className={iconBtnCls}
                    >
                      <Pencil size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4">
              {purchaseFormOpen ? (
                <PurchaseForm
                  key={editingPurchase?.id ?? "new"}
                  initial={editingPurchase}
                  saving={savePurchase.isPending}
                  error={purchaseError}
                  onSubmit={(values) => savePurchase.mutate(values)}
                  onCancel={() => {
                    setPurchaseFormOpen(false);
                    setEditingPurchase(null);
                  }}
                  onDelete={
                    editingPurchase
                      ? () => deletePurchase.mutate(editingPurchase.id)
                      : undefined
                  }
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPurchase(null);
                    setPurchaseError(null);
                    setNotice(null);
                    setPurchaseFormOpen(true);
                  }}
                  className={`flex w-full items-center justify-center gap-2 ${primaryBtnCls}`}
                >
                  <Plus size={18} /> Lançar compra neste cartão
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------------- Cards tab ---------------- */

export function CardsView() {
  const queryClient = useQueryClient();
  const [addingCard, setAddingCard] = useState(false);
  const [newCardError, setNewCardError] = useState<string | null>(null);

  const cardsQuery = useQuery({
    queryKey: ["cards"],
    queryFn: () => api.listCards({}),
  });
  const accountsQuery = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api.listAccounts({}),
  });

  const addCard = useMutation({
    mutationFn: async (values: CardFormValues) => await api.addCard(values),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cards"] });
      setAddingCard(false);
      setNewCardError(null);
    },
    onError: (error) => setNewCardError(error.message),
  });

  const cards = cardsQuery.data?.cards ?? [];
  const accounts = accountsQuery.data?.accounts ?? [];
  const totalOpen = cards.reduce((sum, c) => sum + c.open_spent_cents, 0);
  const withLimit = cards.filter((c) => c.limit_cents > 0);
  const totalLimit = withLimit.reduce((sum, c) => sum + c.limit_cents, 0);
  const totalAvailable = withLimit.reduce(
    (sum, c) => sum + (c.available_cents ?? 0),
    0,
  );

  return (
    <div>
      <p className="text-sm text-[var(--dim)]">
        Aqui é a <strong className="text-[var(--text)]">fatura aberta</strong>:
        o que você está gastando agora, neste ciclo. O que você pagou no mês
        foi a fatura <strong className="text-[var(--text)]">fechada</strong> do
        ciclo anterior — essa fica na aba Mês. As duas não se misturam.
      </p>

      {cardsQuery.isPending && (
        <p className="py-16 text-center text-[var(--dim)]">Carregando…</p>
      )}
      {cardsQuery.error && (
        <p className="py-16 text-center text-[var(--danger)]" role="alert">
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

      {cardsQuery.data && (
        <>
          {cards.length > 0 && (
            <section
              className="mt-5 overflow-hidden rounded-[28px] text-[var(--hero-ink)] shadow-[var(--shadow-lg)]"
              style={{
                background:
                  "linear-gradient(130deg, var(--hero-from), var(--hero-to))",
              }}
              aria-label="Total das faturas abertas"
            >
              <div className="p-5 sm:p-7">
                <p className="text-sm text-white/80">
                  Já gastou nas faturas abertas
                </p>
                <p className="money mt-1 text-4xl font-bold tracking-tight sm:text-5xl">
                  {fmtBRL(totalOpen)}
                </p>
                {withLimit.length > 0 && (
                  <div className="mt-5 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm">
                      Limite total
                      <strong className="money">{fmtBRL(totalLimit)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm">
                      Ainda sobra
                      <strong className="money">{fmtBRL(totalAvailable)}</strong>
                    </span>
                  </div>
                )}
              </div>
            </section>
          )}

          {cards.length === 0 && !addingCard && (
            <p className="mt-6 text-[var(--dim)]">
              Nenhum cartão cadastrado ainda. Adicione o primeiro para começar
              a lançar as compras da fatura aberta.
            </p>
          )}

          <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
            {cards.map((card, index) => (
              <CardSection
                key={card.id}
                card={card}
                accounts={accounts}
                index={index}
              />
            ))}
          </div>

          <div className="mt-6">
            {addingCard ? (
              <div className="mx-auto max-w-xl">
                <CardForm
                  initial={null}
                  saving={addCard.isPending}
                  error={newCardError}
                  onSubmit={(values) => addCard.mutate(values)}
                  onCancel={() => setAddingCard(false)}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNewCardError(null);
                  setAddingCard(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-5 font-semibold text-[var(--accent-strong)] transition hover:border-[var(--accent)] active:scale-[0.99]"
              >
                <Plus size={19} /> Adicionar cartão
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
