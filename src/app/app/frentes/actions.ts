"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { deCampoDataHora, ehTipoVinculo, PROXIMAS } from "@/lib/frentes";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/frentes";

function voltarComErro(path: string, msg: string): never {
  redirect(`${path}?erro=${encodeURIComponent(msg)}`);
}

function dadosFrente(formData: FormData) {
  return {
    title: campo(formData, "titulo"),
    order_ref: campo(formData, "ordem"),
    unit_id: campo(formData, "unidade"),
    sector_id: campo(formData, "setor"),
    location: campo(formData, "local"),
    equipment_tag: campo(formData, "ativo"),
    contractor_id: campo(formData, "executante"),
    responsible_worker_id: campo(formData, "responsavel"),
    planned_start: deCampoDataHora(campo(formData, "inicio")),
    planned_end: deCampoDataHora(campo(formData, "fim")),
  };
}

/** Setor escolhido sem unidade: a unidade vem do setor. */
async function completarUnidade(d: ReturnType<typeof dadosFrente>) {
  if (d.sector_id && !d.unit_id) {
    const supabase = await createClient();
    const { data } = await supabase.from("sectors").select("unit_id").eq("id", d.sector_id).maybeSingle();
    d.unit_id = data?.unit_id ?? null;
  }
  return d;
}

export async function criarFrente(formData: FormData) {
  const org = await requireOrg();
  const d = await completarUnidade(dadosFrente(formData));
  if (!d.title) voltarComErro(PATH, "Descreva a atividade da frente.");
  if (d.planned_start && d.planned_end && d.planned_end < d.planned_start) {
    voltarComErro(PATH, "O fim previsto não pode ser antes do início.");
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("work_fronts")
    .insert({ organization_id: org.id, created_by: user?.id, ...d })
    .select("id")
    .single();
  seErro(PATH, error);
  // O responsável entra também na equipe da frente.
  if (d.responsible_worker_id) {
    await supabase
      .from("front_members")
      .insert({ organization_id: org.id, front_id: data!.id, worker_id: d.responsible_worker_id, role: "responsavel" });
  }
  revalidatePath(PATH, "layout");
  redirect(`${PATH}/${data!.id}`);
}

export async function salvarFrente(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const d = await completarUnidade(dadosFrente(formData));
  if (!d.title) voltarComErro(path, "A frente precisa da descrição da atividade.");
  if (d.planned_start && d.planned_end && d.planned_end < d.planned_start) {
    voltarComErro(path, "O fim previsto não pode ser antes do início.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("work_fronts").update(d).eq("id", id).select("id");
  seErro(path, error);
  if (!data?.length) voltarComErro(path, "Sem permissão para alterar esta frente.");
  revalidatePath(PATH, "layout");
  redirect(`${path}?salvo=1`);
}

/** Muda a situação. Motivo e condição final são exigidos aqui e de novo pelo banco. */
export async function mudarSituacao(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const de = String(formData.get("de"));
  const para = String(formData.get("para"));
  const regra = PROXIMAS[de]?.find((p) => p.para === para);
  if (!regra) voltarComErro(path, "Mudança de situação não permitida.");
  const texto = campo(formData, "texto");
  if (regra.pede && !texto) {
    voltarComErro(path, regra.pede === "condicao" ? "Descreva a condição final." : "Informe o motivo.");
  }
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_fronts")
    .update({
      status: para,
      ...(regra.pede === "condicao" ? { closing_notes: texto } : {}),
      ...(regra.pede === "motivo" ? { status_reason: texto } : {}),
    })
    .eq("id", id)
    .eq("status", de)
    .select("id");
  seErro(path, error);
  if (!data?.length) voltarComErro(path, "A frente mudou enquanto você olhava ou você não tem permissão. Recarregue.");
  revalidatePath(PATH, "layout");
  redirect(path);
}

export async function incluirPessoa(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const trabalhador = campo(formData, "trabalhador");
  if (!trabalhador) voltarComErro(path, "Escolha a pessoa.");
  const supabase = await createClient();
  const { error } = await supabase.from("front_members").insert({
    organization_id: org.id,
    front_id: id,
    worker_id: trabalhador,
    role: String(formData.get("papel") || "executante"),
  });
  if (error?.code === "23505") voltarComErro(path, "Esta pessoa já está na equipe com este papel.");
  seErro(path, error);
  revalidatePath(path);
  redirect(path);
}

export async function retirarPessoa(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const motivo = campo(formData, "motivo");
  if (!motivo) voltarComErro(path, "Informe o motivo da saída da equipe.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("front_members")
    .update({ removed_at: new Date().toISOString(), remove_reason: motivo })
    .eq("id", String(formData.get("membro")))
    .is("removed_at", null)
    .select("id");
  seErro(path, error);
  if (!data?.length) voltarComErro(path, "Sem permissão para alterar a equipe desta frente.");
  revalidatePath(path);
  redirect(path);
}

/** Liga à frente uma APR, PT, inspeção ou evento que já existe, pelo número. */
export async function vincularRegistro(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const tipo = String(formData.get("tipo"));
  const numero = Number(String(formData.get("numero") ?? "").replace(/\D/g, ""));
  if (!ehTipoVinculo(tipo)) voltarComErro(path, "Tipo de registro inválido.");
  if (!Number.isInteger(numero) || numero <= 0) voltarComErro(path, "Informe o número do registro.");
  const supabase = await createClient();
  const { data: alvo, error: e1 } = await supabase
    .from(tipo)
    .select("id, front_id")
    .eq("organization_id", org.id)
    .eq("number", numero)
    .maybeSingle();
  seErro(path, e1);
  if (!alvo) voltarComErro(path, `Registro número ${numero} não encontrado ou sem acesso.`);
  if (alvo.front_id === id) voltarComErro(path, "Este registro já está nesta frente.");
  if (alvo.front_id) voltarComErro(path, "Este registro já está ligado a outra frente. Desligue lá primeiro.");
  const { data, error } = await supabase.from(tipo).update({ front_id: id }).eq("id", alvo.id).select("id");
  seErro(path, error);
  if (!data?.length) voltarComErro(path, "Sem permissão para alterar este registro.");
  revalidatePath(path);
  redirect(path);
}

export async function desvincularRegistro(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const tipo = String(formData.get("tipo"));
  if (!ehTipoVinculo(tipo)) voltarComErro(path, "Tipo de registro inválido.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from(tipo)
    .update({ front_id: null })
    .eq("id", String(formData.get("registro")))
    .eq("front_id", id)
    .select("id");
  seErro(path, error);
  if (!data?.length) voltarComErro(path, "Sem permissão para alterar este registro.");
  revalidatePath(path);
  redirect(path);
}
