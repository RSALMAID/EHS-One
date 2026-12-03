import { createClient } from "./supabase/server";

/** Modelos globais da Biblioteca EHS One (tabela model_library, 0020 e 0022). */
export type ModeloBiblioteca<C = Record<string, unknown>> = {
  code: string;
  title: string;
  category: string | null;
  content: C;
};

export type ConteudoApr = {
  pt?: string;
  etapas: { etapa: string; perigo: string; dano: string; severidade: number; probabilidade: number; controles: string }[];
};
export type ConteudoPt = { tipo: string; nr: string; checklist: string[] };
export type ConteudoRisco = {
  tipo: string;
  perigo: string;
  fonte: string;
  dano: string;
  severidade: number;
  probabilidade: number;
  controles: string;
};
export type ConteudoEpi = { nome: string; troca_dias: number | null; uso: string };
export type ConteudoTreinamento = {
  nome: string;
  nr: string | null;
  carga_horas: number | null;
  validade_meses: number | null;
  conteudo: string;
};

/** Lista os modelos de um tipo. Vazia se o banco ainda não tem a biblioteca. */
export async function modelosDaBiblioteca<C>(kind: string): Promise<ModeloBiblioteca<C>[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("model_library")
    .select("code, title, category, content")
    .eq("kind", kind)
    .eq("active", true)
    .order("category")
    .order("sort");
  return (data ?? []) as ModeloBiblioteca<C>[];
}

export async function modeloDaBiblioteca<C>(kind: string, code: string): Promise<ModeloBiblioteca<C> | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("model_library")
    .select("code, title, category, content")
    .eq("kind", kind)
    .eq("code", code)
    .maybeSingle();
  return (data as ModeloBiblioteca<C> | null) ?? null;
}

/** Agrupa por categoria para <optgroup>. */
export function porCategoria<T extends { category: string | null }>(lista: T[]) {
  const grupos = new Map<string, T[]>();
  for (const m of lista) {
    const k = m.category ?? "Outros";
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  return [...grupos.entries()];
}
