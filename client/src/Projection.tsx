// Aba Projeção de gastos: SÓ os gastos variáveis do mês — os custos
// avulsos lançados no dia a dia (Pix/dinheiro na aba Mês +
// compras nas faturas abertas dos cartões). Contas fixas, contas pagas,
// faturas pagas, parcelas antigas e receita NÃO entram aqui: nem nos
// totais, nem na média, nem nos gráficos.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, QrCode, TrendingUp } from "lucide-react";
import { api, type ApiResponse } from "./api";
import { panelCls } from "./ui";
import { dayOf, fmtBRL, monthLabel } from "./finance";

type Projection = ApiResponse<typeof api, "getProjection">;
type Bucket = Projection["pix"];

function BucketSection({
  title,
  bucket,
  daysInMonth,
  Icon,
  color,
}: {
  title: string;
  bucket: Bucket;
  daysInMonth: number;
  Icon: typeof QrCode;
  color: string;
}) {
  return (
    <section className={`${panelCls} p-5`} aria-label={title}>
      <h2 className="flex items-center gap-2.5 text-base font-semibold">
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
        {title}
      </h2>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        <div>
          <dt className="text-xs font-medium text-[var(--dim)]">Já gastou</dt>
          <dd className="money mt-1 text-sm font-bold whitespace-nowrap sm:text-lg">
            {fmtBRL(bucket.spent_cents)}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-[var(--dim)]">Média por dia</dt>
          <dd className="money mt-1 text-sm font-bold whitespace-nowrap sm:text-lg">
            {fmtBRL(Math.round(bucket.daily_avg_cents))}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-[var(--dim)]">
            Projeção até dia {daysInMonth}
          </dt>
          <dd className="money mt-1 text-sm font-bold whitespace-nowrap text-[var(--accent-strong)] sm:text-lg">
            {fmtBRL(bucket.projected_cents)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/* Line chart: cumulative variable spending up to today (solid), then the
   projection line to the last day of the month (dashed), extending the
   same daily average. Pix + card combined. */
function ProjectionLineChart({ data }: { data: Projection }) {
  const { days_elapsed, days_in_month } = data;
  const totalAvg =
    (data.pix.daily_avg_cents + data.card.daily_avg_cents) as number;
  const projectedTotal =
    data.pix.projected_cents + data.card.projected_cents;

  const actual: Array<{ day: number; cents: number }> = [];
  let acc = 0;
  for (const d of data.daily) {
    acc += d.pix_cents + d.card_cents;
    actual.push({ day: dayOf(d.date), cents: acc });
  }
  const projected: Array<{ day: number; cents: number }> = [];
  const lastActual = actual[actual.length - 1];
  if (lastActual) projected.push({ ...lastActual });
  for (let day = days_elapsed + 1; day <= days_in_month; day++) {
    projected.push({
      day,
      cents: Math.round(data.spent_total_cents + totalAvg * (day - days_elapsed)),
    });
  }

  const W = 640;
  const H = 240;
  const PAD_L = 8;
  const PAD_R = 8;
  const PAD_T = 16;
  const PAD_B = 24;
  const maxCents = Math.max(projectedTotal, data.spent_total_cents, 1);
  const x = (day: number) =>
    PAD_L + ((day - 1) / Math.max(days_in_month - 1, 1)) * (W - PAD_L - PAD_R);
  const y = (cents: number) =>
    PAD_T + (1 - cents / maxCents) * (H - PAD_T - PAD_B);
  const toPoints = (pts: Array<{ day: number; cents: number }>) =>
    pts.map((p) => `${x(p.day).toFixed(1)},${y(p.cents).toFixed(1)}`).join(" ");
  const areaPoints =
    actual.length > 1
      ? `${x(actual[0]?.day ?? 1).toFixed(1)},${(H - PAD_B).toFixed(1)} ${toPoints(actual)} ${x(lastActual?.day ?? 1).toFixed(1)},${(H - PAD_B).toFixed(1)}`
      : "";
  const gridLevels = [0.25, 0.5, 0.75, 1];

  return (
    <section className={`${panelCls} p-5`} aria-label="Projeção do gasto acumulado">
      <h2 className="flex items-center gap-2.5 text-base font-semibold">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-strong)]"
        >
          <TrendingUp size={18} />
        </span>
        Projeção até o fim do mês
      </h2>
      <p className="mt-2 text-sm text-[var(--dim)]">
        Gasto variável acumulado até hoje e, no mesmo ritmo, até o dia{" "}
        {days_in_month}:{" "}
        <strong className="money text-[var(--text)]">{fmtBRL(projectedTotal)}</strong>
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-3 w-full"
        role="img"
        aria-label={`Linha do gasto variável acumulado: ${fmtBRL(data.spent_total_cents)} até hoje, dia ${days_elapsed}, projetando ${fmtBRL(projectedTotal)} até o dia ${days_in_month}.`}
      >
        {gridLevels.map((level) => (
          <g key={level}>
            <line
              x1={PAD_L}
              y1={y(maxCents * level)}
              x2={W - PAD_R}
              y2={y(maxCents * level)}
              stroke="var(--border)"
              strokeWidth="1"
              strokeDasharray={level === 1 ? undefined : "3 4"}
            />
            <text
              x={PAD_L}
              y={y(maxCents * level) - 4}
              fontSize="11"
              fill="var(--dim)"
            >
              {fmtBRL(Math.round(maxCents * level))}
            </text>
          </g>
        ))}
        <line
          x1={PAD_L}
          y1={H - PAD_B}
          x2={W - PAD_R}
          y2={H - PAD_B}
          stroke="var(--border)"
          strokeWidth="1"
        />
        {areaPoints && (
          <polygon points={areaPoints} fill="var(--accent)" opacity="0.12" />
        )}
        {actual.length > 1 && (
          <polyline
            points={toPoints(actual)}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {projected.length > 1 && (
          <polyline
            points={toPoints(projected)}
            fill="none"
            stroke="var(--amber)"
            strokeWidth="3"
            strokeDasharray="6 5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {lastActual && (
          <circle
            cx={x(lastActual.day)}
            cy={y(lastActual.cents)}
            r="4.5"
            fill="var(--accent)"
            stroke="var(--surface)"
            strokeWidth="2"
          />
        )}
        <text x={PAD_L} y={H - 6} fontSize="11" fill="var(--dim)">
          dia 1
        </text>
        {lastActual && days_elapsed > 1 && days_elapsed < days_in_month && (
          <text
            x={x(lastActual.day)}
            y={H - 6}
            fontSize="11"
            fill="var(--dim)"
            textAnchor="middle"
          >
            hoje
          </text>
        )}
        <text x={W - PAD_R} y={H - 6} fontSize="11" fill="var(--dim)" textAnchor="end">
          dia {days_in_month}
        </text>
      </svg>
      <p className="mt-1 flex flex-wrap gap-4 text-xs text-[var(--dim)]">
        <span>
          <span
            className="mr-1.5 inline-block h-1 w-5 rounded-full bg-[var(--accent)] align-middle"
            aria-hidden="true"
          />
          Acumulado até hoje
        </span>
        <span>
          <span
            className="mr-1.5 inline-block h-1 w-5 rounded-full bg-[var(--amber)] align-middle"
            aria-hidden="true"
          />
          Projeção no mesmo ritmo
        </span>
      </p>
    </section>
  );
}

/* Bar chart: variable spending per day, with a category filter — all
   categories together (stacked Pix + card) or one category at a time. */
function DailyChart({ data }: { data: Projection }) {
  const [filter, setFilter] = useState<string>("todas");

  const categories = useMemo(() => {
    const totals = new Map<string, number>();
    for (const c of data.daily_categories) {
      totals.set(c.category, (totals.get(c.category) ?? 0) + c.cents);
    }
    return [...totals.entries()]
      .map(([category, cents]) => ({ category, cents }))
      .sort((a, b) => b.cents - a.cents);
  }, [data.daily_categories]);

  const filteredByDate = useMemo(() => {
    if (filter === "todas") return null;
    const map = new Map<string, number>();
    for (const c of data.daily_categories) {
      if (c.category === filter) {
        map.set(c.date, (map.get(c.date) ?? 0) + c.cents);
      }
    }
    return map;
  }, [data.daily_categories, filter]);

  const values = data.daily.map((d) =>
    filteredByDate
      ? (filteredByDate.get(d.date) ?? 0)
      : d.pix_cents + d.card_cents,
  );
  const max = Math.max(1, ...values);
  const filterTotal = categories.find((c) => c.category === filter)?.cents;

  return (
    <section className={`${panelCls} p-5`} aria-label="Gasto variável de cada dia">
      <h2 className="text-base font-semibold">Gasto por dia</h2>

      {categories.length > 0 && (
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar o gráfico por categoria"
        >
          <button
            type="button"
            aria-pressed={filter === "todas"}
            onClick={() => setFilter("todas")}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition active:scale-95 ${
              filter === "todas"
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "bg-[var(--surface-2)] text-[var(--dim)] hover:text-[var(--text)]"
            }`}
          >
            Todas
          </button>
          {categories.map((c) => (
            <button
              key={c.category}
              type="button"
              aria-pressed={filter === c.category}
              onClick={() => setFilter(c.category)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition active:scale-95 ${
                filter === c.category
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "bg-[var(--surface-2)] text-[var(--dim)] hover:text-[var(--text)]"
              }`}
            >
              {c.category}
            </button>
          ))}
        </div>
      )}

      {filteredByDate && filterTotal != null && (
        <p className="mt-3 text-sm text-[var(--dim)]">
          {filter} até hoje:{" "}
          <strong className="money text-[var(--text)]">
            {fmtBRL(filterTotal)}
          </strong>
        </p>
      )}

      <div
        className="mt-4 flex h-36 items-end gap-1"
        role="img"
        aria-label={
          filteredByDate
            ? `Barras do gasto diário da categoria ${filter}, do dia 1 até hoje, dia ${data.days_elapsed}.`
            : `Barras do gasto variável diário de Pix e cartão do dia 1 até hoje, dia ${data.days_elapsed}.`
        }
      >
        {data.daily.map((d, i) => {
          const total = values[i] ?? 0;
          return (
            <div
              key={d.date}
              className="flex min-w-0 flex-1 flex-col items-center justify-end self-stretch"
              title={`Dia ${dayOf(d.date)}: ${fmtBRL(total)}`}
            >
              <div className="flex w-full max-w-7 flex-1 flex-col justify-end overflow-hidden rounded-t-md">
                {filteredByDate ? (
                  <div
                    className="w-full bg-[var(--accent)]"
                    style={{ height: `${(total / max) * 100}%` }}
                  />
                ) : (
                  <>
                    <div
                      className="w-full bg-[var(--amber)]"
                      style={{ height: `${(d.card_cents / max) * 100}%` }}
                    />
                    <div
                      className="w-full bg-[var(--accent)]"
                      style={{ height: `${(d.pix_cents / max) * 100}%` }}
                    />
                  </>
                )}
              </div>
              <span className="mt-1.5 text-[10px] leading-none text-[var(--dim)]">
                {dayOf(d.date)}
              </span>
            </div>
          );
        })}
      </div>
      {!filteredByDate && (
        <p className="mt-3 flex gap-4 text-xs text-[var(--dim)]">
          <span>
            <span
              className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--accent)] align-middle"
              aria-hidden="true"
            />
            Pix / dinheiro
          </span>
          <span>
            <span
              className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[3px] bg-[var(--amber)] align-middle"
              aria-hidden="true"
            />
            Cartão
          </span>
        </p>
      )}
    </section>
  );
}

export function ProjectionView() {
  const query = useQuery({
    queryKey: ["projection"],
    queryFn: () => api.getProjection({}),
  });
  const data = query.data;

  if (query.isPending) {
    return <p className="py-16 text-center text-[var(--dim)]">Carregando…</p>;
  }
  if (query.error || !data) {
    return (
      <p className="py-16 text-center text-[var(--danger)]" role="alert">
        Não consegui calcular a projeção.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => void query.refetch()}
        >
          Tentar de novo
        </button>
      </p>
    );
  }

  const hasSpending = data.spent_total_cents > 0;
  const projectedTotal = data.pix.projected_cents + data.card.projected_cents;

  return (
    <div>
      <section
        className="overflow-hidden rounded-[28px] text-[var(--hero-ink)] shadow-[var(--shadow-lg)]"
        style={{
          background:
            "linear-gradient(130deg, var(--hero-from), var(--hero-to))",
        }}
        aria-label="Resumo da projeção"
      >
        <div className="p-5 sm:p-7">
          <p className="text-sm text-white/80 [&::first-letter]:uppercase">
            {monthLabel(data.month)} · até hoje, dia {data.days_elapsed} de{" "}
            {data.days_in_month}
            {data.days_remaining > 0 &&
              ` · faltam ${data.days_remaining} ${
                data.days_remaining === 1 ? "dia" : "dias"
              }`}
          </p>
          <p className="mt-4 text-sm text-white/80">
            Gastos variáveis até hoje
          </p>
          <p className="money mt-1 text-4xl font-bold tracking-tight sm:text-5xl">
            {fmtBRL(data.spent_total_cents)}
          </p>
          {hasSpending && (
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm">
                No mesmo ritmo, fecha o mês em
                <strong className="money">{fmtBRL(projectedTotal)}</strong>
              </span>
            </div>
          )}
          <p className="mt-4 text-sm text-white/75">
            Só os gastos variáveis (Pix, dinheiro e cartão) — contas fixas e
            contas pagas não entram.
          </p>
        </div>
      </section>

      {!hasSpending ? (
        <p className={`${panelCls} mt-6 p-8 text-center text-[var(--dim)]`}>
          Ainda não há gastos variáveis lançados neste mês. Quando você lançar
          os primeiros gastos no Pix ou no cartão, a projeção aparece aqui.
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <BucketSection
              title="Pix / dinheiro"
              bucket={data.pix}
              daysInMonth={data.days_in_month}
              Icon={QrCode}
              color="#0c7a4b"
            />
            <BucketSection
              title="Cartão de crédito"
              bucket={data.card}
              daysInMonth={data.days_in_month}
              Icon={CreditCard}
              color="#a86e08"
            />
          </div>
          <ProjectionLineChart data={data} />
          <DailyChart data={data} />
        </div>
      )}
    </div>
  );
}
