"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/equipe";

function dados(formData: FormData) {
  return {
    full_name: campo(formData, "nome") ?? "",
    email: campo(formData, "email")?.toLowerCase() ?? null,
    sector_id: campo(formData, "setor"),
    job_role_id: campo(formData, "cargo"),
    leader_id: campo(formData, "lider"),
    is_contractor: formData.get("terceiro") === "on",
  };
}

/** Inclui um trabalhador usando os setores e cargos que o administrador já cadastrou. */
export async function incluir(formData: FormData) {
  const org = await requireOrg();
  const d = dados(formData);
  if (!d.full_name) redirect(`${PATH}?erro=${encodeURIComponent("Informe o nome completo.")}`);
  const supabase = await createClient();
  const { error } = await supabase.from("workers").insert({ organization_id: org.id, ...d });
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${encodeURIComponent(`${d.full_name} incluído.`)}`);
}

/** Edita nome, e-mail, setor, cargo, líder e se é terceiro. */
export async function editar(formData: FormData) {
  const org = await requireOrg();
  const d = dados(formData);
  if (!d.full_name) redirect(`${PATH}?erro=${encodeURIComponent("O nome não pode ficar vazio.")}`);
  const supabase = await createClient();
  const { error } = await supabase
    .from("workers")
    .update(d)
    .eq("id", String(formData.get("id")))
    .eq("organization_id", org.id);
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${encodeURIComponent("Alterações salvas.")}`);
}

/** Desliga (ou reativa) o trabalhador. Nada é apagado: o histórico de EPI, APR, PT e eventos fica guardado. */
export async function mudarSituacao(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const ativo = formData.get("ativo") === "sim";
  const supabase = await createClient();
  const { error } = await supabase.from("workers").update({ active: ativo }).eq("id", id).eq("organization_id", org.id);
  seErro(PATH, error);
  // Quem foi desligado não deve mais poder aceitar um convite pendente para o Meu EHS.
  if (!ativo) await supabase.from("invitations").delete().eq("worker_id", id).is("accepted_at", null);
  revalidatePath(PATH);
  redirect(`${PATH}?ok=${encodeURIComponent(ativo ? "Trabalhador reativado." : "Trabalhador desligado. O histórico continua guardado.")}`);
}

/** Anonimiza um trabalhador desligado (LGPD): troca nome e apaga CPF, e-mail e login, mantendo os registros de SST. */
export async function anonimizar(formData: FormData) {
  await requireOrg();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("anonimizar_trabalhador", {
    p_worker: String(formData.get("id")),
    p_motivo: String(formData.get("motivo") ?? ""),
  });
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}?ver=desligados&ok=${encodeURIComponent(`Dados pessoais anonimizados: agora é ${data}.`)}`);
}
