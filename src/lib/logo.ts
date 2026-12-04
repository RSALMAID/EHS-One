import type { SupabaseClient } from "@supabase/supabase-js";

export const LOGO_TIPOS = ["image/png", "image/jpeg", "image/webp"];
export const LOGO_MAX_BYTES = 1024 * 1024;

/** Endereço temporário (1 hora) da logo da empresa, ou null se não houver. A logo fica em bucket privado. */
export async function urlLogo(supabase: SupabaseClient, orgId: string): Promise<string | null> {
  const { data: org, error } = await supabase.from("organizations").select("logo_path").eq("id", orgId).single();
  if (error || !org?.logo_path) return null; // sem o SQL 0039 a coluna não existe: segue sem logo
  const { data } = await supabase.storage.from("logos").createSignedUrl(org.logo_path, 3600);
  return data?.signedUrl ?? null;
}
