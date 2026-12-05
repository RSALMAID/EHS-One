import type { SupabaseClient } from "@supabase/supabase-js";

/** Campos do fluxo do evento (SQL 0059), lidos à parte para a tela não quebrar se o SQL ainda não rodou. */
export type FluxoEvento = {
  id: string;
  matrix_size: number | null;
  permit_id: string | null;
  apr_id: string | null;
  risk_id: string | null;
  investigation_due: string | null;
  closing_notes: string | null;
  cancel_reason: string | null;
  reopened_at: string | null;
  reopen_reason: string | null;
};

const COLUNAS = "id, matrix_size, permit_id, apr_id, risk_id, investigation_due, closing_notes, cancel_reason, reopened_at, reopen_reason";

export async function lerFluxoEventos(supabase: SupabaseClient, ids: string[]): Promise<Map<string, FluxoEvento> | null> {
  const mapa = new Map<string, FluxoEvento>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("events").select(COLUNAS).in("id", ids.slice(i, i + 100));
    if (error) return null;
    for (const f of (data ?? []) as FluxoEvento[]) mapa.set(f.id, f);
  }
  return mapa;
}

/** Nome de quem relatou, respeitando o pedido de sigilo (decidido pelo banco). null = sem o SQL 0059. */
export async function relatorDoEvento(supabase: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("evento_relator", { p_id: id });
  return error ? null : ((data as string | null) ?? null);
}

/** Investigação atrasada: prazo passou e o evento segue aberto. */
export function atrasado(status: string, prazo: string | null | undefined) {
  if (!prazo || !["relatado", "em_analise", "em_investigacao"].includes(status)) return false;
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return prazo < hoje;
}
