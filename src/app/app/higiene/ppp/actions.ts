"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/higiene/ppp";

/** NIT, nascimento e sexo do trabalhador, que só o PPP pede. */
export async function salvarDadosPpp(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("trabalhador"));
  const sexo = String(formData.get("sexo"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("workers")
    .update({
      nit: campo(formData, "nit"),
      birth_date: campo(formData, "nascimento"),
      sex: sexo === "M" || sexo === "F" ? sexo : null,
    })
    .eq("id", id);
  seErro(`${PATH}/${id}`, error);
  revalidatePath(`${PATH}/${id}`);
}

export async function adicionarLotacao(formData: FormData) {
  const org = await requireOrg();
  const trabalhador = String(formData.get("trabalhador"));
  const path = `${PATH}/${trabalhador}`;
  const inicio = campo(formData, "inicio");
  if (!inicio) redirect(`${path}?erro=${encodeURIComponent("Informe o início do período.")}`);
  const supabase = await createClient();
  const { error } = await supabase.from("worker_assignments").insert({
    organization_id: org.id,
    worker_id: trabalhador,
    started_on: inicio,
    ended_on: campo(formData, "fim"),
    sector_id: campo(formData, "setor"),
    job_role_id: campo(formData, "cargo"),
    function_name: campo(formData, "funcao"),
    cbo: campo(formData, "cbo"),
    group_id: campo(formData, "ghe"),
    activities: campo(formData, "atividades"),
  });
  seErro(path, error);
  revalidatePath(path);
}

export async function excluirLotacao(formData: FormData) {
  await requireOrg();
  const trabalhador = String(formData.get("trabalhador"));
  const supabase = await createClient();
  const { error } = await supabase.from("worker_assignments").delete().eq("id", String(formData.get("id")));
  seErro(`${PATH}/${trabalhador}`, error);
  revalidatePath(`${PATH}/${trabalhador}`);
}
