// Peças visuais compartilhadas do redesign: tema (claro / escuro / sistema),
// classes de formulário e botões, e o ícone colorido de cada categoria.

import { useCallback, useEffect, useState } from "react";
import {
  Baby,
  Banknote,
  Car,
  CreditCard,
  Dumbbell,
  Gamepad2,
  GraduationCap,
  HeartPulse,
  Home,
  PawPrint,
  Plane,
  Receipt,
  Shirt,
  ShoppingCart,
  UtensilsCrossed,
  Wallet,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";

/* ---------------- Tema ---------------- */

export type ThemePref = "sistema" | "claro" | "escuro";

const THEME_KEY = "controle-financeiro-tema";

function readStoredTheme(): ThemePref {
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    if (raw === "claro" || raw === "escuro" || raw === "sistema") return raw;
  } catch {
    // Sem armazenamento disponível: segue o sistema.
  }
  return "sistema";
}

function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

/**
 * Tema escolhido pela pessoa, guardado no aparelho. "sistema" acompanha o
 * modo claro/escuro do celular ou computador; "claro"/"escuro" fixam o perfil.
 */
export function useTheme() {
  const [pref, setPrefState] = useState<ThemePref>(() => readStoredTheme());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    systemPrefersDark(),
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (pref === "claro") root.dataset.theme = "light";
    else if (pref === "escuro") root.dataset.theme = "dark";
    else delete root.dataset.theme;
  }, [pref]);

  const setPref = useCallback((next: ThemePref) => {
    setPrefState(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // A escolha vale para esta sessão mesmo sem guardar.
    }
  }, []);

  const dark = pref === "escuro" || (pref === "sistema" && systemDark);
  const toggle = useCallback(() => {
    setPref(dark ? "claro" : "escuro");
  }, [dark, setPref]);

  return { pref, setPref, dark, toggle };
}

/* ---------------- Classes compartilhadas ---------------- */

export const panelCls =
  "rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow)]";

export const inputCls =
  "mt-1.5 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-base text-[var(--text)] placeholder:text-[var(--dim)]";

export const labelCls = "block text-sm font-medium text-[var(--text)]";

export const primaryBtnCls =
  "rounded-[var(--radius)] bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--on-accent)] shadow-[var(--shadow)] transition hover:bg-[var(--accent-strong)] active:scale-[0.99] disabled:opacity-50";

export const ghostBtnCls =
  "rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-medium text-[var(--text)] transition hover:bg-[var(--surface-2)] active:scale-[0.99] disabled:opacity-50";

export const outlineAccentBtnCls =
  "rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 font-semibold text-[var(--accent-strong)] transition active:scale-[0.99] disabled:opacity-50";

export const iconBtnCls =
  "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)] active:scale-95";

/* ---------------- Ícone da categoria ---------------- */

type CategoryStyle = { Icon: LucideIcon; color: string };

const CATEGORY_STYLES: Array<{ match: string[]; style: CategoryStyle }> = [
  { match: ["receita", "salário", "salario", "renda"], style: { Icon: Banknote, color: "#0c7a4b" } },
  { match: ["casa", "aluguel", "condomínio", "condominio"], style: { Icon: Home, color: "#b45309" } },
  { match: ["mercado", "feira"], style: { Icon: ShoppingCart, color: "#15803d" } },
  { match: ["alimentação", "alimentacao", "restaurante", "ifood", "padaria", "almoço", "almoco"], style: { Icon: UtensilsCrossed, color: "#ea580c" } },
  { match: ["saúde", "saude", "farmácia", "farmacia", "médico", "medico", "dentista", "psicóloga", "psicologa"], style: { Icon: HeartPulse, color: "#dc2626" } },
  { match: ["filhos", "criança", "crianca", "bebê", "bebe"], style: { Icon: Baby, color: "#db2777" } },
  { match: ["transporte", "gasolina", "uber", "estacionamento", "carro"], style: { Icon: Car, color: "#2563eb" } },
  { match: ["educação", "educacao", "escola", "curso", "faculdade"], style: { Icon: GraduationCap, color: "#7c3aed" } },
  { match: ["lazer", "jogos", "jogo", "cinema"], style: { Icon: Gamepad2, color: "#9333ea" } },
  { match: ["cartão", "cartao", "fatura"], style: { Icon: CreditCard, color: "#0f766e" } },
  { match: ["assinatura", "streaming", "netflix", "internet", "celular"], style: { Icon: Wifi, color: "#0891b2" } },
  { match: ["energia", "luz", "água", "agua", "conta de"], style: { Icon: Zap, color: "#ca8a04" } },
  { match: ["academia", "esporte"], style: { Icon: Dumbbell, color: "#65a30d" } },
  { match: ["viagem", "passagem", "hotel"], style: { Icon: Plane, color: "#0284c7" } },
  { match: ["pet", "cachorro", "gato"], style: { Icon: PawPrint, color: "#a16207" } },
  { match: ["roupa", "vestuário", "vestuario"], style: { Icon: Shirt, color: "#c026d3" } },
  { match: ["imposto", "taxa", "contador"], style: { Icon: Receipt, color: "#475569" } },
];

export function CategoryBadge({
  category,
  kind,
}: {
  category: string;
  kind?: "receita" | "despesa";
}) {
  const lower = category.toLowerCase();
  const found = CATEGORY_STYLES.find((entry) =>
    entry.match.some((word) => lower.includes(word)),
  );
  const { Icon, color } =
    found?.style ??
    (kind === "receita"
      ? { Icon: Banknote, color: "#0c7a4b" }
      : { Icon: Wallet, color: "#64748b" });
  return (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
      style={{
        color,
        backgroundColor: `color-mix(in srgb, ${color} 13%, transparent)`,
      }}
    >
      <Icon size={20} strokeWidth={2} />
    </span>
  );
}
