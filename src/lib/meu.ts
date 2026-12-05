import { requireOrg } from "./org";
import { createClient } from "./supabase/server";

/** Dados do próprio trabalhador logado, usados nas telas do Meu EHS. */
export async function meusDados() {
  const org = await requireOrg();
  const supabase = await createClient();
  const wid = org.workerId!;
  const [{ data: ficha }, { data: entregas }] = await Promise.all([
    supabase.from("workers").select("id, full_name, job_role_id, job_roles(name), sectors(name)").eq("id", wid).single(),
    supabase
      .from("ppe_deliveries")
      .select("id, delivered_on, quantity, ca_number, signature_name, confirmed_at, ppe_items(name)")
      .eq("worker_id", wid)
      .order("delivered_on", { ascending: false }),
  ]);
  const w = ficha as unknown as {
    id: string;
    full_name: string;
    job_role_id: string | null;
    job_roles: { name: string } | null;
    sectors: { name: string } | null;
  };

  return {
    org,
    trabalhador: w,
    entregas: (entregas ?? []) as unknown as {
      id: string;
      delivered_on: string;
      quantity: number;
      ca_number: string | null;
      signature_name: string | null;
      confirmed_at: string | null;
      ppe_items: { name: string } | null;
    }[],
  };
}
