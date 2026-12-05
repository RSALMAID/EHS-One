import type { SupabaseClient } from "@supabase/supabase-js";
import { somarDias, hoje } from "@/lib/datas";

export type Alteracao = {
  id: number;
  table_name: string;
  record_id: string;
  operation: "INSERT" | "UPDATE" | "DELETE";
  changed_by: string | null;
  changed_at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  justification: string | null;
};
export type Acesso = { id: number; user_id: string | null; kind: string; detail: Record<string, unknown>; at: string };
export type Filtros = { ver: "alteracoes" | "acessos"; dias: number; tabela: string; op: string };

export function lerFiltros(sp: Record<string, string | undefined>): Filtros {
  const dias = [7, 30, 90, 365].includes(Number(sp.dias)) ? Number(sp.dias) : 30;
  return {
    ver: sp.ver === "acessos" ? "acessos" : "alteracoes",
    dias,
    tabela: sp.tabela ?? "",
    op: ["INSERT", "UPDATE", "DELETE"].includes(sp.op ?? "") ? (sp.op as string) : "",
  };
}

const LIMITE = 500;

/** Histórico de alterações ou de acessos da empresa (o banco só devolve a quem pode ver). */
export async function buscarHistorico(supabase: SupabaseClient, orgId: string, f: Filtros) {
  const desde = `${somarDias(hoje(), -f.dias)}T00:00:00-03:00`;
  if (f.ver === "acessos") {
    const { data, error } = await supabase
      .from("access_log")
      .select("id, user_id, kind, detail, at")
      .eq("organization_id", orgId)
      .gte("at", desde)
      .order("at", { ascending: false })
      .limit(LIMITE);
    return { alteracoes: [] as Alteracao[], acessos: (data ?? []) as Acesso[], erro: error };
  }
  let q = supabase
    .from("audit_log")
    .select("id, table_name, record_id, operation, changed_by, changed_at, old_data, new_data, justification")
    .eq("organization_id", orgId)
    .gte("changed_at", desde)
    .order("changed_at", { ascending: false })
    .limit(LIMITE);
  if (f.tabela) q = q.eq("table_name", f.tabela);
  if (f.op) q = q.eq("operation", f.op);
  const { data, error } = await q;
  return { alteracoes: (data ?? []) as Alteracao[], acessos: [] as Acesso[], erro: error };
}

export type Pessoa = { user_id: string; email: string; full_name: string };

export async function pessoasDaEmpresa(supabase: SupabaseClient, orgId: string) {
  const { data } = await supabase.rpc("org_people", { p_org: orgId });
  const mapa = new Map(((data ?? []) as Pessoa[]).map((p) => [p.user_id, p.full_name]));
  return (id: string | null) => (id ? (mapa.get(id) ?? "Equipe EHS One ou ex-usuário") : "Sistema ou banco");
}
