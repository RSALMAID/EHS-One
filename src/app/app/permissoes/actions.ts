"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { ehPermissao } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/permissoes";
const erro = (msg: string): never => redirect(`${PATH}?erro=${encodeURIComponent(msg)}`);

/** Concede uma permissão a uma pessoa, numa unidade ou em todas. O banco confere de novo quem pode conceder. */
export async function conceder(formData: FormData) {
  const org = await requireOrg();
  if (!ehAdministrador(org.role)) erro("Só o administrador concede permissões.");
  const pessoa = campo(formData, "pessoa");
  const permissao = campo(formData, "permissao") ?? "";
  if (!pessoa) erro("Escolha a pessoa.");
  if (!ehPermissao(permissao)) erro("Escolha a permissão.");
  const supabase = await createClient();
  const { error } = await supabase.from("member_capabilities").insert({
    organization_id: org.id,
    user_id: pessoa,
    capability: permissao,
    unit_id: campo(formData, "unidade"),
  });
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${encodeURIComponent("Permissão concedida.")}`);
}

/** Revoga uma permissão. Nada é apagado: fica no histórico com o motivo, quem revogou e quando. */
export async function revogar(formData: FormData) {
  const org = await requireOrg();
  if (!ehAdministrador(org.role)) erro("Só o administrador revoga permissões.");
  const motivo = campo(formData, "motivo");
  if (!motivo) erro("Informe o motivo para revogar.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("member_capabilities")
    .update({ revoked_at: new Date().toISOString(), revoke_reason: motivo })
    .eq("id", String(formData.get("id")))
    .eq("organization_id", org.id)
    .is("revoked_at", null);
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${encodeURIComponent("Permissão revogada. Ela continua no histórico.")}`);
}
