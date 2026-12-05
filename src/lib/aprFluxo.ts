import type { SupabaseClient } from "@supabase/supabase-js";
import { lerMatriz, type Matriz, matrizPadrao } from "./matriz";

/** Campos do fluxo da APR (SQL 0057), lidos à parte para a tela não quebrar se o SQL ainda não rodou. */
export type FluxoApr = {
  id: string;
  matrix_size: number;
  expires_at: string | null;
  started_at: string | null;
  started_by: string | null;
  ended_at: string | null;
  ended_by: string | null;
  end_reason: string | null;
};

export async function lerFluxoApr(supabase: SupabaseClient, ids: string[]): Promise<Map<string, FluxoApr>> {
  const mapa = new Map<string, FluxoApr>();
  // Em partes de 100 para o endereço da consulta não ficar longo demais.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from("aprs")
      .select("id, matrix_size, expires_at, started_at, started_by, ended_at, ended_by, end_reason")
      .in("id", ids.slice(i, i + 100));
    if (error) return mapa;
    for (const f of (data ?? []) as FluxoApr[]) mapa.set(f.id, f);
  }
  return mapa;
}

/** Marca como Expirada as APRs com a validade vencida. Sem o SQL 0057 (ou para o Auditor) não faz nada. */
export async function expirarAprs(supabase: SupabaseClient, orgId: string) {
  await supabase.rpc("expirar_aprs", { p_org: orgId });
}

export const VALIDADE_PADRAO_HORAS = 24;

/** Validade da APR em horas, definida pela empresa (padrão 24 h). */
export async function validadeAprHoras(supabase: SupabaseClient, orgId: string): Promise<number> {
  const { data, error } = await supabase.from("apr_settings").select("validity_hours").eq("organization_id", orgId).maybeSingle();
  return error || !data ? VALIDADE_PADRAO_HORAS : (data.validity_hours as number);
}

/** Matriz usada pela APR: a da empresa, se o tamanho for o mesmo com que a APR foi criada; senão a padrão daquele tamanho. */
export async function matrizDaApr(supabase: SupabaseClient, orgId: string, tamanho: number): Promise<Matriz> {
  const m = await lerMatriz(supabase, orgId);
  return m.size === tamanho ? m : matrizPadrao(tamanho);
}

/** Rótulo "3 · Grave" de uma nota na matriz. */
export const rotuloNota = (labels: string[], n: number | null | undefined) => (n ? `${n} · ${labels[n - 1] ?? ""}` : "—");

/** APRs que valem para pedir PT: aprovadas ou em execução, dentro da validade. Sem o SQL 0057, só as aprovadas. */
export async function aprsValidas(supabase: SupabaseClient, orgId: string) {
  const consulta = (estados: string[]) =>
    supabase.from("aprs").select("id, number, title").eq("organization_id", orgId).in("status", estados).order("number", { ascending: false });
  let { data, error } = await consulta(["aprovada", "em_execucao"]);
  if (error) ({ data, error } = await consulta(["aprovada"]));
  const lista = (data ?? []) as { id: string; number: number; title: string }[];
  const fluxo = await lerFluxoApr(supabase, lista.map((a) => a.id));
  const agora = Date.now();
  return { data: lista.filter((a) => !fluxo.get(a.id)?.expires_at || new Date(fluxo.get(a.id)!.expires_at!).getTime() > agora) };
}
