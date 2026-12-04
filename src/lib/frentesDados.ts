import { opcoesSetor } from "./setores";
import { createClient } from "./supabase/server";

/** Opções dos campos da frente: unidades, setores, contratadas ativas e trabalhadores ativos. */
export async function opcoesFrente(orgId: string) {
  const supabase = await createClient();
  const [unidades, setores, contratadas, trabalhadores] = await Promise.all([
    supabase.from("units").select("id, name").eq("organization_id", orgId).order("name"),
    opcoesSetor(orgId),
    supabase.from("contractors").select("id, name").eq("organization_id", orgId).eq("active", true).order("name"),
    supabase
      .from("workers")
      .select("id, full_name, contractor_id")
      .eq("organization_id", orgId)
      .eq("active", true)
      .order("full_name"),
  ]);
  const nomeContratada = (id: string | null) => contratadas.data?.find((c) => c.id === id)?.name;
  return {
    unidades: (unidades.data ?? []).map((u) => ({ id: u.id, label: u.name })),
    setores,
    contratadas: (contratadas.data ?? []).map((c) => ({ id: c.id, label: c.name })),
    trabalhadores: (trabalhadores.data ?? []).map((t) => ({
      id: t.id,
      label: t.contractor_id ? `${t.full_name} (${nomeContratada(t.contractor_id) ?? "terceiro"})` : t.full_name,
    })),
  };
}
