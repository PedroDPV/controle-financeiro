// Widget: a glanceable view of the current month — how much is left and how
// much is still to pay. Reads the same getMonth action the app uses, built
// from the widget kit so it matches the app's new look.

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { Glance, WidgetFrame } from "./widget-kit";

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
  const monthName = MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? "";

  return (
    <WidgetFrame>
      {query.isPending && (
        <Glance label={`Sobrou · ${monthName.slice(0, 3)}`} value="…" />
      )}
      {query.error && (
        <Glance
          label={`Sobrou · ${monthName.slice(0, 3)}`}
          value="—"
          caption="Não foi possível carregar."
        />
      )}
      {s && (
        <Glance
          label={`Sobrou · ${monthName.slice(0, 3)}`}
          value={fmtBRL(s.balance_cents)}
          tone={s.balance_cents < 0 ? "alert" : undefined}
          caption={
            s.overdue_count > 0
              ? `A pagar ${fmtBRL(s.pending_expense_cents)} · ${s.overdue_count} vencida${s.overdue_count === 1 ? "" : "s"}`
              : `A pagar ${fmtBRL(s.pending_expense_cents)}`
          }
          rows={[
            {
              id: "falta-pagar",
              title: `Falta pagar · ${fmtBRL(s.pending_expense_cents)}`,
            },
            {
              id: "contas",
              title: `Contas pendentes · ${s.pending_count}`,
            },
          ]}
        />
      )}
    </WidgetFrame>
  );
}
