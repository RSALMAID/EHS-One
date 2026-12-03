"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { APOSENTADORIA, INSALUBRIDADE, TIPOS_LAUDO } from "@/lib/laudos";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/higiene/laudos";

const simNao = (v: FormDataEntryValue | null) => (v === "S" ? true : v === "N" ? false : null);

function dadosLaudo(formData: FormData) {
  const tipo = String(formData.get("tipo"));
  return {
    kind: TIPOS_LAUDO[tipo] ? tipo : "outro",
    title: campo(formData, "titulo") ?? TIPOS_LAUDO[tipo] ?? "Laudo",
    issued_on: campo(formData, "emissao"),
    valid_until: campo(formData, "revisao"),
    responsible_name: campo(formData, "responsavel"),
    responsible_council: campo(formData, "conselho"),
    responsible_nit: campo(formData, "nit"),
    art_number: campo(formData, "art"),
    document_id: campo(formData, "documento"),
    notes: campo(formData, "obs"),
  };
}

export async function criarLaudo(formData: FormData) {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("technical_reports")
    .insert({ ...dadosLaudo(formData), organization_id: org.id })
    .select("id")
    .single();
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}/${data!.id}`);
}

export async function salvarLaudo(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("technical_reports").update(dadosLaudo(formData)).eq("id", id);
  seErro(`${PATH}/${id}`, error);
  revalidatePath(PATH, "layout");
  redirect(`${PATH}/${id}`);
}

export async function excluirLaudo(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("technical_reports").delete().eq("id", id);
  seErro(`${PATH}/${id}`, error);
  revalidatePath(PATH);
  redirect(PATH);
}

/** Inclui ou atualiza a conclusão do laudo para um GHE. */
export async function salvarConclusao(formData: FormData) {
  const org = await requireOrg();
  const laudo = String(formData.get("laudo"));
  const path = `${PATH}/${laudo}`;
  const grupo = campo(formData, "ghe");
  if (!grupo) redirect(`${path}?erro=${encodeURIComponent("Escolha o GHE.")}`);
  const ins = String(formData.get("insalubridade"));
  const apos = String(formData.get("aposentadoria"));
  const supabase = await createClient();
  const { error } = await supabase.from("report_findings").upsert(
    {
      organization_id: org.id,
      report_id: laudo,
      group_id: grupo,
      agents: campo(formData, "agentes"),
      insalubrity: INSALUBRIDADE[ins] ? ins : "nao",
      hazardous: formData.get("periculosidade") === "S",
      special_retirement: APOSENTADORIA[apos] ? apos : "nao",
      epc_effective: simNao(formData.get("epc")),
      epi_effective: simNao(formData.get("epi")),
      basis: campo(formData, "fundamentacao"),
    },
    { onConflict: "report_id,group_id" },
  );
  seErro(path, error);
  revalidatePath(path);
}

export async function excluirConclusao(formData: FormData) {
  await requireOrg();
  const laudo = String(formData.get("laudo"));
  const supabase = await createClient();
  const { error } = await supabase.from("report_findings").delete().eq("id", String(formData.get("id")));
  seErro(`${PATH}/${laudo}`, error);
  revalidatePath(`${PATH}/${laudo}`);
}
