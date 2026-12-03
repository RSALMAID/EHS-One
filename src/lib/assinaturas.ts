import { createClient } from "./supabase/server";

export type AssinaturaRegistro = {
  target_id: string;
  signer_name: string;
  mode: "proprio" | "presencial";
  image: string;
  signed_at: string;
  ip: string | null;
  hash: string;
};

/** Assinaturas desenhadas (0023) dos registros pedidos, por id do registro. Vazio sem a 0023. */
export async function assinaturasDe(tipo: "tarefa" | "epi" | "treinamento", ids: string[]) {
  const mapa = new Map<string, AssinaturaRegistro>();
  if (!ids.length) return mapa;
  const supabase = await createClient();
  const { data } = await supabase
    .from("record_signatures")
    .select("target_id, signer_name, mode, image, signed_at, ip, hash")
    .eq("kind", tipo)
    .in("target_id", ids);
  for (const a of (data ?? []) as AssinaturaRegistro[]) mapa.set(a.target_id, a);
  return mapa;
}

/** A 0023 está no banco? (decide se o quadro de assinatura aparece) */
export async function temAssinaturaDesenhada() {
  const supabase = await createClient();
  const { error } = await supabase.from("record_signatures").select("id", { head: true, count: "exact" }).limit(1);
  return !error;
}

export const DECLARACAO_EPI =
  "Declaro que recebi este EPI gratuitamente, fui orientado sobre o uso correto, guarda e conservação, e me comprometo a usá-lo e a comunicar qualquer dano (NR-6).";

export const DECLARACAO_TREINAMENTO =
  "Declaro que participei deste treinamento, com o conteúdo e a carga horária informados.";
