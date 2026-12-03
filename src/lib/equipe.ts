import { createClient } from "./supabase/server";

export type SituacaoItem = "ok" | "a_vencer" | "vencido" | "falta";
export type SituacaoAso = "em_dia" | "a_vencer" | "vencido" | "sem" | "falar_seguranca";

export type MembroEquipe = {
  worker_id: string;
  full_name: string;
  job_role: string | null;
  sector: string | null;
  aso: SituacaoAso;
  aso_due: string | null;
  trainings: { nome: string; situacao: SituacaoItem; vence: string | null }[];
  ppe_last: string | null;
  ppe_unconfirmed: number;
};

export const ROTULO_ASO: Record<SituacaoAso, { texto: string; classe: string }> = {
  em_dia: { texto: "ASO em dia", classe: "bg-emerald-100 text-emerald-800" },
  a_vencer: { texto: "ASO vence em 30 dias", classe: "bg-amber-100 text-amber-800" },
  vencido: { texto: "ASO vencido", classe: "bg-red-100 text-red-800" },
  sem: { texto: "Sem ASO", classe: "bg-red-100 text-red-800" },
  // Inapto ou com restrição: o líder não vê o detalhe médico, só que precisa falar com a segurança.
  falar_seguranca: { texto: "ASO: fale com a segurança", classe: "bg-amber-100 text-amber-800" },
};

export const ROTULO_ITEM: Record<SituacaoItem, { texto: string; classe: string }> = {
  ok: { texto: "Em dia", classe: "bg-emerald-100 text-emerald-800" },
  a_vencer: { texto: "Vence em 30 dias", classe: "bg-amber-100 text-amber-800" },
  vencido: { texto: "Vencido", classe: "bg-red-100 text-red-800" },
  falta: { texto: "Não fez", classe: "bg-red-100 text-red-800" },
};

/** Pontos de atenção de uma pessoa da equipe (vazio = tudo em dia). */
export function pendencias(m: MembroEquipe): number {
  return (
    (m.aso === "em_dia" ? 0 : 1) + m.trainings.filter((t) => t.situacao !== "ok").length + (m.ppe_unconfirmed ? 1 : 0)
  );
}

/** Equipe do líder logado. Vazia se ele não lidera ninguém (ou se o script 0031 ainda não rodou). */
export async function minhaEquipe(): Promise<MembroEquipe[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_team");
  if (error) return [];
  return (data ?? []) as MembroEquipe[];
}
