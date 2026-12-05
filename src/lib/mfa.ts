import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/**
 * Verificação em duas etapas (MFA) desta sessão. "aal2" = entrou com o código do app autenticador.
 * Lido do próprio token da sessão (não vai ao servidor do Supabase).
 */
export const mfaDaSessao = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return { atual: data?.currentLevel ?? "aal1", temFator: data?.nextLevel === "aal2" };
});

export async function mfaOk() {
  return (await mfaDaSessao()).atual === "aal2";
}

/** Caminho da tela de MFA, voltando para onde a pessoa estava. */
export function telaMfa(voltar: string) {
  return `/seguranca?next=${encodeURIComponent(voltar)}`;
}
