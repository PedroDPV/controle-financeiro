// Widget: a glanceable view of the current month — how much is left and how
// much is still to pay. Reads the same getMonth action the app uses.

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { widgetId, widgetSize } from "./spaceTarget";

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

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function Widget() {
  const month = currentMonth();
  const query = useQuery({
    queryKey: ["month", month],
    queryFn: () => api.getMonth({ month }),
  });
  const s = query.data?.summary;
  const big = widgetSize === "large" || widgetSize === "medium";
  const monthName = MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? "";

  return (
    <div
      className="flex h-screen w-screen flex-col items-center justify-center p-3 text-center"
      data-widget={widgetId ?? "default"}
      data-widget-size={widgetSize ?? "small"}
      style={{ color: "var(--text)" }}
    >
      {query.isPending && <p className="text-sm">Carregando…</p>}
      {query.error && <p className="text-sm">Não foi possível carregar.</p>}
      {s && (
        <>
          <p className="text-xs" style={{ color: "var(--dim)" }}>
            Sobrou em {monthName}
          </p>
          <p
            className={`ledger money font-bold ${big ? "text-4xl" : "text-2xl"}`}
            style={{
              color:
                s.balance_cents < 0 ? "var(--danger)" : "var(--accent)",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {fmtBRL(s.balance_cents)}
          </p>
          <p className={`mt-1 ${big ? "text-sm" : "text-xs"}`}>
            Falta pagar:{" "}
            <strong style={{ color: "var(--amber)" }}>
              {fmtBRL(s.pending_expense_cents)}
            </strong>
            {s.pending_count > 0 &&
              ` · ${s.pending_count} ${s.pending_count === 1 ? "conta" : "contas"}`}
          </p>
          {s.overdue_count > 0 && (
            <p
              className={big ? "text-sm" : "text-xs"}
              style={{ color: "var(--danger)" }}
            >
              {s.overdue_count} vencida{s.overdue_count === 1 ? "" : "s"}
            </p>
          )}
        </>
      )}
    </div>
  );
}
