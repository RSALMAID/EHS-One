import type { SupabaseClient } from "@supabase/supabase-js";

/** Matriz de risco da empresa (3x3, 4x4 ou 5x5). Nível = severidade × probabilidade. */
export type Faixa = { nome: string; min: number };
export type Matriz = {
  size: 3 | 4 | 5;
  severity_labels: string[];
  probability_labels: string[];
  bands: Faixa[];
  /** false quando a empresa ainda usa a matriz padrão (nunca salvou a sua). */
  configurada?: boolean;
};

const PADRAO: Record<3 | 4 | 5, Matriz> = {
  3: {
    size: 3,
    severity_labels: ["Leve", "Moderada", "Grave"],
    probability_labels: ["Improvável", "Possível", "Provável"],
    bands: [{ nome: "Baixo", min: 1 }, { nome: "Moderado", min: 3 }, { nome: "Alto", min: 6 }],
  },
  4: {
    size: 4,
    severity_labels: ["Leve", "Moderada", "Grave", "Gravíssima"],
    probability_labels: ["Rara", "Improvável", "Possível", "Provável"],
    bands: [{ nome: "Baixo", min: 1 }, { nome: "Moderado", min: 4 }, { nome: "Alto", min: 8 }, { nome: "Crítico", min: 12 }],
  },
  5: {
    size: 5,
    severity_labels: ["Leve", "Baixa", "Moderada", "Grave", "Gravíssima"],
    probability_labels: ["Rara", "Improvável", "Possível", "Provável", "Quase certa"],
    bands: [{ nome: "Baixo", min: 1 }, { nome: "Moderado", min: 5 }, { nome: "Alto", min: 10 }, { nome: "Crítico", min: 17 }],
  },
};

export function matrizPadrao(size: number): Matriz {
  const t = (size === 3 || size === 4 ? size : 5) as 3 | 4 | 5;
  return { ...PADRAO[t], configurada: false };
}

/** Lê a matriz da empresa; sem matriz salva (ou sem o SQL 0055) usa a 5x5 padrão. */
export async function lerMatriz(supabase: SupabaseClient, orgId: string): Promise<Matriz> {
  const { data, error } = await supabase
    .from("risk_matrices")
    .select("size, severity_labels, probability_labels, bands")
    .eq("organization_id", orgId)
    .maybeSingle();
  if (error || !data) return matrizPadrao(5);
  return { ...(data as Matriz), configurada: true };
}

// Cores do mais baixo ao mais alto, conforme o número de faixas.
const CORES: Record<number, string[]> = {
  2: ["bg-emerald-200 text-slate-900", "bg-red-600 text-white"],
  3: ["bg-emerald-200 text-slate-900", "bg-amber-300 text-slate-900", "bg-red-600 text-white"],
  4: ["bg-emerald-200 text-slate-900", "bg-amber-300 text-slate-900", "bg-orange-500 text-white", "bg-red-600 text-white"],
};

/** Faixa (nome, cor e posição de 0 = mais baixa) de um nível na matriz da empresa. */
export function faixaDe(m: Matriz, nivel: number | null | undefined) {
  const n = nivel ?? 0;
  let i = 0;
  m.bands.forEach((b, k) => {
    if (n >= b.min) i = k;
  });
  const cores = CORES[m.bands.length] ?? CORES[4];
  return { nome: m.bands[i]?.nome ?? "—", cor: cores[i] ?? cores[cores.length - 1], indice: i, ultima: i === m.bands.length - 1 };
}

/** Texto das faixas: "Baixo 1–4 · Moderado 5–9 · …". */
export function textoFaixas(m: Matriz) {
  const max = m.size * m.size;
  return m.bands.map((b, i) => `${b.nome} ${b.min}–${(m.bands[i + 1]?.min ?? max + 1) - 1}`).join(" · ");
}

export const SITUACAO_RISCO: Record<string, string> = {
  ativo: "Ativo",
  em_revisao: "Em revisão",
  controlado: "Controlado",
  eliminado: "Eliminado",
};

/** Campos novos do risco (SQL 0055), lidos à parte para a tela não quebrar se o SQL ainda não rodou. */
export type ExtraRisco = { id: string; status: string; additional_controls: string | null; matrix_size: number };
export async function extrasDosRiscos(supabase: SupabaseClient, orgId: string): Promise<Map<string, ExtraRisco>> {
  const { data, error } = await supabase
    .from("risks")
    .select("id, status, additional_controls, matrix_size")
    .eq("organization_id", orgId);
  return new Map(error ? [] : ((data ?? []) as ExtraRisco[]).map((r) => [r.id, r]));
}

/** Aviso fixo do inventário (tela e Excel). */
export const AVISO_PGR =
  "Inventário de apoio à gestão de riscos. A validade técnica do PGR depende de revisão e assinatura de profissional legalmente habilitado.";
