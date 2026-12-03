"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { classificarAep, dadosDoFormulario, numeroErgo, pendenciasAep, type DadosAep } from "@/lib/ergonomia";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/ergonomia";

function inteiro(formData: FormData, nome: string): number | null {
  const v = String(formData.get(nome) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function voltarComErro(path: string, msg: string): never {
  redirect(`${path}?erro=${encodeURIComponent(msg)}`);
}

async function autor() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user, nome: (user?.user_metadata?.full_name as string | undefined) || user?.email || "" };
}

/* ---------------- Postos de trabalho ---------------- */

function dadosPosto(formData: FormData) {
  return {
    name: campo(formData, "nome"),
    tag: campo(formData, "tag"),
    sector_id: campo(formData, "setor"),
    job_role_id: campo(formData, "cargo"),
    activities: campo(formData, "atividades"),
    workers_count: inteiro(formData, "pessoas"),
  };
}

export async function criarPosto(formData: FormData) {
  const org = await requireOrg();
  const path = `${PATH}/postos`;
  const d = dadosPosto(formData);
  if (!d.name) voltarComErro(path, "Dê um nome ao posto.");
  const supabase = await createClient();
  const { error } = await supabase.from("ergo_workstations").insert({ organization_id: org.id, ...d });
  seErro(path, error);
  revalidatePath(PATH, "layout");
}

export async function salvarPosto(formData: FormData) {
  await requireOrg();
  const path = `${PATH}/postos`;
  const d = dadosPosto(formData);
  if (!d.name) voltarComErro(path, "O posto precisa de um nome.");
  const supabase = await createClient();
  const { error } = await supabase
    .from("ergo_workstations")
    .update({ ...d, active: formData.get("ativo") === "on" })
    .eq("id", String(formData.get("id")));
  seErro(path, error);
  revalidatePath(PATH, "layout");
}

/* ---------------- AEP ---------------- */

export async function criarAep(formData: FormData) {
  const org = await requireOrg();
  const { supabase, nome } = await autor();
  const posto = campo(formData, "posto");
  let setor: string | null = null;
  if (posto) {
    const { data } = await supabase.from("ergo_workstations").select("sector_id").eq("id", posto).maybeSingle();
    setor = data?.sector_id ?? null;
  }
  const dados: DadosAep = { hist: [{ em: new Date().toISOString(), acao: "Criada", por: nome }], resp: { nome } };
  const { data, error } = await supabase
    .from("ergo_assessments")
    .insert({
      organization_id: org.id,
      kind: "aep",
      workstation_id: posto,
      sector_id: setor,
      assessed_on: campo(formData, "data") ?? undefined,
      evaluators: nome || null,
      level: -1,
      priority: -1,
      data: dados,
    })
    .select("id")
    .single();
  seErro(PATH, error);
  redirect(`${PATH}/aep/${data!.id}`);
}

async function lerAep(id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ergo_assessments")
    .select("id, number, status, version, data, workstation_id, aet_decision")
    .eq("id", id)
    .eq("kind", "aep")
    .maybeSingle();
  if (error || !data) voltarComErro(PATH, error?.message ?? "AEP não encontrada.");
  return { supabase, aep: data as { id: string; number: number; status: string; version: number; data: DadosAep; workstation_id: string | null; aet_decision: string | null } };
}

export async function salvarAep(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/aep/${id}`;
  const { supabase, aep } = await lerAep(id);
  if (aep.status === "aprovada") voltarComErro(path, "AEP aprovada não pode ser alterada. Reabra para editar.");

  const dados = dadosDoFormulario(formData, aep.data ?? {});
  const c = classificarAep(dados);
  const posto = campo(formData, "posto");
  const { error } = await supabase
    .from("ergo_assessments")
    .update({
      workstation_id: posto,
      sector_id: campo(formData, "setor"),
      assessed_on: campo(formData, "data") ?? undefined,
      evaluators: campo(formData, "avaliadores"),
      aet_decision: campo(formData, "aetDec"),
      level: c.nivel,
      priority: c.p,
      data: dados,
    })
    .eq("id", id);
  seErro(path, error);
  revalidatePath(PATH, "layout");
  redirect(`${path}?salvo=1`);
}

async function mudarStatus(id: string, novo: "rascunho" | "revisao" | "aprovada", acao: string) {
  const org = await requireOrg();
  const path = `${PATH}/aep/${id}`;
  const { supabase, aep } = await lerAep(id);
  const { user, nome } = await autor();
  const dados: DadosAep = { ...(aep.data ?? {}) };

  if (novo === "aprovada") {
    if (org.role !== "proprietario" && org.role !== "admin_ehs") {
      voltarComErro(path, "Só o proprietário ou o administrador de EHS aprova a AEP.");
    }
    const { count } = await supabase
      .from("actions")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id)
      .eq("origin", "ergonomia")
      .eq("origin_ref", id);
    const c = classificarAep(dados);
    const falta = pendenciasAep(dados, c, {
      temPosto: !!aep.workstation_id,
      temAcao: (count ?? 0) > 0,
      aetDecisao: aep.aet_decision,
    });
    if (falta.length) voltarComErro(path, `Antes de aprovar: ${falta.join("; ")}.`);
  }

  dados.hist = [...(dados.hist ?? []), { em: new Date().toISOString(), acao, por: nome }];
  const { error } = await supabase
    .from("ergo_assessments")
    .update({
      status: novo,
      data: dados,
      version: acao === "Reaberta" ? aep.version + 1 : aep.version,
      approved_by: novo === "aprovada" ? (user?.id ?? null) : null,
      approved_at: novo === "aprovada" ? new Date().toISOString() : null,
    })
    .eq("id", id);
  seErro(path, error);
  revalidatePath(PATH, "layout");
}

export async function enviarRevisao(formData: FormData) {
  await mudarStatus(String(formData.get("id")), "revisao", "Enviada para revisão");
}
export async function aprovarAep(formData: FormData) {
  await mudarStatus(String(formData.get("id")), "aprovada", "Aprovada");
}
export async function reabrirAep(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  if (org.role !== "proprietario" && org.role !== "admin_ehs") {
    voltarComErro(`${PATH}/aep/${id}`, "Só o proprietário ou o administrador de EHS reabre uma AEP aprovada.");
  }
  await mudarStatus(id, "rascunho", "Reaberta");
}

export async function excluirAep(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const { supabase, aep } = await lerAep(id);
  if (aep.status === "aprovada") voltarComErro(`${PATH}/aep/${id}`, "AEP aprovada não pode ser excluída.");
  const { error } = await supabase.from("ergo_assessments").delete().eq("id", id);
  seErro(`${PATH}/aep/${id}`, error);
  revalidatePath(PATH, "layout");
  redirect(PATH);
}

/** Cria uma ação no Plano de ação ligada à AEP. */
export async function criarAcaoDaAep(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/aep/${id}`;
  const acao = campo(formData, "acao");
  if (!acao) voltarComErro(path, "Descreva a ação.");
  const { supabase, aep } = await lerAep(id);
  const { error } = await supabase.from("actions").insert({
    organization_id: org.id,
    origin: "ergonomia",
    origin_ref: id,
    problem: campo(formData, "problema") ?? `Ergonomia: ${numeroErgo("aep", aep.number)}`,
    action: acao,
    responsible_id: campo(formData, "responsavel"),
    due_date: campo(formData, "prazo"),
  });
  seErro(path, error);
  revalidatePath(path);
  revalidatePath("/app/acoes");
}
