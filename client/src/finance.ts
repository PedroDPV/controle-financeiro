// Shared money/date helpers for the finance UI (month tab and cards tab).

export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export const CATEGORIES = [
  "Receita", "Casa — dividido", "Casa", "Mercado", "Saúde", "Filhos",
  "Transporte", "Educação", "Lazer", "Cartão", "Outros",
];

export function fmtBRL(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1] ?? ""} de ${y}`;
}

export function monthShort(month: string): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  return `${MONTH_NAMES[m - 1] ?? ""}/${y}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y = 2026, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function dayOf(date: string): number {
  return Number(date.slice(8, 10)) || 1;
}

export function parseBRLToCents(raw: string): number | null {
  const s = raw.replace(/[^\d.,]/g, "");
  if (!s) return null;
  const normalized = s.includes(",")
    ? s.replace(/\./g, "").replace(",", ".")
    : s;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
