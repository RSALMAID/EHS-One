"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/historico";

/** Restaura um registro excluído (e o que foi excluído junto com ele), a partir do histórico. */
export async function restaurar(formData: FormData) {
  const org = await requireOrg();
  if (!ehAdministrador(org.role)) redirect(PATH);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("restaurar_registro", { p_id: Number(formData.get("id")) });
  const volta = String(formData.get("volta") ?? "") || PATH;
  const destino = volta.startsWith(PATH) ? volta : PATH;
  const sep = destino.includes("?") ? "&" : "?";
  if (error) redirect(`${destino}${sep}erro=${encodeURIComponent(error.message)}`);
  revalidatePath(PATH);
  redirect(
    `${destino}${sep}ok=${encodeURIComponent(data ? `${data} registro(s) restaurado(s).` : "Esse registro já estava no sistema.")}`,
  );
}
