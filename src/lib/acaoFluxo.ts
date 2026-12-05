import type { SupabaseClient } from "@supabase/supabase-js";

/** Campos do fluxo da ação (SQL 0060), lidos à parte para a tela não quebrar se o SQL ainda não rodou. */
export type FluxoAcao = {
  id: string;
  submitted_at: string | null;
  validated_at: string | null;
  return_reason: string | null;
  cancel_reason: string | null;
  reopen_reason: string | null;
  due_original: string | null;
  due_changes: number;
  efficacy_due: string | null;
  followup_of: string | null;
};

const COLUNAS = "id, submitted_at, validated_at, return_reason, cancel_reason, reopen_reason, due_original, due_changes, efficacy_due, followup_of";

/** null = SQL 0060 ainda não rodado. */
export async function lerFluxoAcoes(supabase: SupabaseClient, ids: string[]): Promise<Map<string, FluxoAcao> | null> {
  const mapa = new Map<string, FluxoAcao>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("actions").select(COLUNAS).in("id", ids.slice(i, i + 100));
    if (error) return null;
    for (const f of (data ?? []) as FluxoAcao[]) mapa.set(f.id, f);
  }
  return mapa;
}

export type MudancaPrazo = { action_id: string; old_due: string | null; new_due: string; reason: string; changed_at: string };

export async function historicoPrazos(supabase: SupabaseClient, ids: string[]): Promise<MudancaPrazo[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("action_due_changes")
    .select("action_id, old_due, new_due, reason, changed_at")
    .in("action_id", ids.slice(0, 200))
    .order("changed_at");
  return error ? [] : ((data ?? []) as MudancaPrazo[]);
}
