import type { SupabaseClient } from "@supabase/supabase-js";

/** Campos do fluxo da PT (SQL 0058), lidos à parte para a tela não quebrar se o SQL ainda não rodou. */
export type FluxoPt = {
  id: string;
  suspended_at: string | null;
  suspend_reason: string | null;
  closed_by: string | null;
  closing_checks: Record<string, boolean> | null;
  received_by: string | null;
};

export async function lerFluxoPt(supabase: SupabaseClient, id: string): Promise<FluxoPt | null> {
  const { data, error } = await supabase
    .from("work_permits")
    .select("id, suspended_at, suspend_reason, closed_by, closing_checks, received_by")
    .eq("id", id)
    .maybeSingle();
  return error ? null : (data as FluxoPt | null);
}

/** Marca PTs vencidas e suspende as que têm APR que deixou de valer. Sem o SQL 0058 (ou para o Auditor) não faz nada. */
export async function expirarPts(supabase: SupabaseClient, orgId: string) {
  const { error } = await supabase.rpc("expirar_pts", { p_org: orgId });
  if (error) await supabase.rpc("expirar_aprs", { p_org: orgId });
}

export type MedicaoGas = {
  id: string;
  measured_at: string;
  measured_by: string | null;
  instrument: string | null;
  o2: number;
  lel: number;
  h2s: number | null;
  co: number | null;
  within_limits: boolean;
};

/** Medições de gás da PT, da mais nova para a mais antiga. null = SQL 0058 ainda não rodado. */
export async function medicoesGas(supabase: SupabaseClient, ptId: string): Promise<MedicaoGas[] | null> {
  const { data, error } = await supabase
    .from("permit_gas_readings")
    .select("id, measured_at, measured_by, instrument, o2, lel, h2s, co, within_limits")
    .eq("permit_id", ptId)
    .order("measured_at", { ascending: false });
  return error ? null : ((data ?? []) as MedicaoGas[]);
}
