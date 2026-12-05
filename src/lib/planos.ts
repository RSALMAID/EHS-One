import { createClient } from "./supabase/server";

export type Plano = { code: string; name: string; description: string | null; price_label: string | null; sort: number; listed: boolean };
export type Modulo = { code: string; name: string; sort: number };

/**
 * Módulos vendidos na V1 comercial. Os demais (saúde, treinamentos, DDS, CIPA, terceiros…)
 * foram retirados do sistema e não aparecem nos planos, mesmo que ainda existam no banco.
 */
export const MODULOS_V1 = ["cadastros", "pgr", "acoes", "epi", "eventos", "analise_causas", "apr_pt", "inspecoes", "dashboard"];

/** Catálogo: planos, módulos da V1 e quais módulos cada plano inclui. */
export async function catalogo() {
  const supabase = await createClient();
  const [{ data: planos }, { data: modulos }, { data: pm }] = await Promise.all([
    supabase.from("plans").select("*").order("sort"),
    supabase.from("modules").select("code, name, sort").order("sort"),
    supabase.from("plan_modules").select("plan, module_code"),
  ]);
  const inclui = new Set((pm ?? []).map((x) => `${x.plan}|${x.module_code}`));
  return {
    planos: (planos ?? []) as Plano[],
    modulos: ((modulos ?? []) as Modulo[]).filter((m) => MODULOS_V1.includes(m.code)),
    inclui: (plano: string, modulo: string) => inclui.has(`${plano}|${modulo}`),
  };
}

export const STATUS_PEDIDO: Record<string, string> = {
  pendente: "Aguardando a equipe EHS One",
  atendido: "Atendido",
  cancelado: "Cancelado",
};
