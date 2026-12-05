import { createClient } from "./supabase/server";

export type TipoAcesso = "login" | "exportacao" | "foto";

/**
 * Registra um acesso no histórico (0054): login, exportação ou abertura de fotos.
 * Nunca atrapalha a tela: se o banco ainda não tem a 0054 ou der erro, só anota no log do servidor.
 */
export async function registrarAcesso(orgId: string | null, tipo: TipoAcesso, detalhe: Record<string, unknown> = {}) {
  try {
    const supabase = await createClient();
    const { error } = await supabase.rpc("registrar_acesso", { p_org: orgId, p_tipo: tipo, p_detalhe: detalhe });
    if (error && !["PGRST202", "42883"].includes(error.code ?? "")) console.error("registrar_acesso:", error);
  } catch (e) {
    console.error("registrar_acesso:", e);
  }
}
