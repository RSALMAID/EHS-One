"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { FREQUENCIAS, TIPOS_LICENCA } from "@/lib/licencas";

const PATH = "/app/ambiente/licencas";

function dadosLicenca(formData: FormData) {
  const tipo = String(formData.get("tipo"));
  const dias = Number(formData.get("antecedencia"));
  return {
    kind: TIPOS_LICENCA[tipo] ? tipo : "outra",
    number: campo(formData, "numero"),
    agency: campo(formData, "orgao"),
    activity: campo(formData, "atividade"),
    unit_id: campo(formData, "unidade"),
    issued_on: campo(formData, "emissao"),
    valid_until: campo(formData, "validade"),
    renewal_days: Number.isInteger(dias) && dias >= 0 && dias <= 730 ? dias : 120,
    renewal_requested_on: campo(formData, "renovacao"),
    notes: campo(formData, "obs"),
  };
}

export async function criarLicenca(formData: FormData) {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("env_licenses")
    .insert({ ...dadosLicenca(formData), organization_id: org.id })
    .select("id")
    .single();
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}/${data!.id}`);
}

export async function salvarLicenca(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("env_licenses").update(dadosLicenca(formData)).eq("id", id);
  seErro(`${PATH}/${id}`, error);
  revalidatePath(PATH, "layout");
  redirect(`${PATH}/${id}`);
}

export async function excluirLicenca(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("env_licenses").delete().eq("id", id);
  seErro(`${PATH}/${id}`, error);
  revalidatePath(PATH);
  redirect(PATH);
}

export async function adicionarCondicionante(formData: FormData) {
  const org = await requireOrg();
  const licenca = String(formData.get("licenca"));
  const path = `${PATH}/${licenca}`;
  const descricao = campo(formData, "descricao");
  if (!descricao) redirect(`${path}?erro=${encodeURIComponent("Descreva a condicionante.")}`);
  const freq = String(formData.get("frequencia"));
  const supabase = await createClient();
  const { error } = await supabase.from("license_conditions").insert({
    organization_id: org.id,
    license_id: licenca,
    code: campo(formData, "codigo"),
    description: descricao,
    frequency: FREQUENCIAS[freq] ? freq : "unica",
    next_due_on: freq === "continua" ? null : campo(formData, "prazo"),
    responsible_id: campo(formData, "responsavel"),
  });
  seErro(path, error);
  revalidatePath(path);
}

export async function cumprirCondicionante(formData: FormData) {
  await requireOrg();
  const licenca = String(formData.get("licenca"));
  const path = `${PATH}/${licenca}`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("fulfill_condition", {
    p_condition: String(formData.get("id")),
    p_done_on: campo(formData, "data"),
    p_protocol: campo(formData, "protocolo"),
    p_notes: campo(formData, "obs"),
  });
  seErro(path, error);
  revalidatePath(PATH, "layout");
}

export async function excluirCondicionante(formData: FormData) {
  await requireOrg();
  const licenca = String(formData.get("licenca"));
  const supabase = await createClient();
  const { error } = await supabase.from("license_conditions").delete().eq("id", String(formData.get("id")));
  seErro(`${PATH}/${licenca}`, error);
  revalidatePath(`${PATH}/${licenca}`);
}
