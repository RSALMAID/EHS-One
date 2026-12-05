import { createClient } from "./supabase/server";

export type MembroEquipe = {
  worker_id: string;
  full_name: string;
  job_role: string | null;
  sector: string | null;
  ppe_last: string | null;
  ppe_unconfirmed: number;
};

/** Pontos de atenção de uma pessoa da equipe (vazio = tudo em dia). */
export function pendencias(m: MembroEquipe): number {
  return m.ppe_unconfirmed ? 1 : 0;
}

/** Equipe do líder logado. Vazia se ele não lidera ninguém (ou se o script 0031 ainda não rodou). */
export async function minhaEquipe(): Promise<MembroEquipe[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_team");
  if (error) return [];
  return (data ?? []) as MembroEquipe[];
}
