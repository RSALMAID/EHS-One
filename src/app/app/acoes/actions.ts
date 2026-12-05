"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nomeArquivo, ORIGENS_V1 } from "@/lib/acoes";
import { campo, seErro, traduzErro, voltaSegura } from "@/lib/form";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/acoes";
const plano = (id: string) => `${PATH}/plano/${id}`;

function atualizar() {
  revalidatePath(PATH, "layout");
  revalidatePath("/app");
  revalidatePath("/meu", "layout");
}

export async function criarPlano(formData: FormData) {
  const org = await requireOrg();
  const titulo = campo(formData, "titulo");
  if (!titulo) return;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("action_plans")
    .insert({
      organization_id: org.id,
      title: titulo,
      objective: campo(formData, "objetivo"),
      origin: ORIGENS_V1[String(formData.get("origem"))] ? String(formData.get("origem")) : "pgr",
      owner_id: campo(formData, "dono"),
      due_date: campo(formData, "prazo"),
    })
    .select("id")
    .single();
  seErro(PATH, error);
  redirect(plano(data!.id));
}

export async function salvarPlano(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const titulo = campo(formData, "titulo");
  if (!titulo) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("action_plans")
    .update({
      title: titulo,
      objective: campo(formData, "objetivo"),
      owner_id: campo(formData, "dono"),
      due_date: campo(formData, "prazo"),
    })
    .eq("id", id);
  seErro(plano(id), error);
  atualizar();
}

export async function criarAcao(formData: FormData) {
  const org = await requireOrg();
  const planoId = String(formData.get("plano"));
  const problema = campo(formData, "problema");
  const acao = campo(formData, "acao");
  if (!problema || !acao) return;
  const supabase = await createClient();
  const { data: p } = await supabase.from("action_plans").select("origin, origin_ref").eq("id", planoId).single();
  const { error } = await supabase.from("actions").insert({
    organization_id: org.id,
    plan_id: planoId,
    origin: p?.origin ?? "pgr",
    origin_ref: p?.origin_ref ?? null,
    problem: problema,
    action: acao,
    responsible_id: campo(formData, "responsavel"),
    due_date: campo(formData, "prazo"),
    evidence_required: campo(formData, "evidencia"),
  });
  seErro(plano(planoId), error);
  atualizar();
}

const semFuncao = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === "PGRST202" || /could not find the function/i.test(e.message));

/** Muda a situação pelo servidor (SQL 0060). Sem o SQL, cai na gravação antiga da situação (quando houver). */
async function fluxo(formData: FormData, funcao: string, args: Record<string, unknown>, antigo?: string) {
  await requireOrg();
  const id = String(formData.get("id"));
  const volta = voltaSegura(formData.get("voltar"), PATH);
  const supabase = await createClient();
  const { error } = await supabase.rpc(funcao, { p_id: id, ...args });
  if (semFuncao(error)) {
    if (!antigo) erro(volta, "Esta ação precisa do SQL 0060 rodado no banco.");
    const { error: e2 } = await supabase
      .from("actions")
      .update({ status: antigo, closed_at: antigo === "concluida" || antigo === "cancelada" ? new Date().toISOString() : null })
      .eq("id", id);
    seErro(volta, e2);
  } else if (error) {
    erro(volta, traduzErro(error.message));
  }
  atualizar();
  redirect(volta);
}

const erro = (volta: string, msg: string): never => redirect(`${volta}${volta.includes("?") ? "&" : "?"}erro=${encodeURIComponent(msg)}`);

export async function iniciarAcao(formData: FormData) {
  await fluxo(formData, "iniciar_acao", {}, "em_andamento");
}
export async function enviarParaValidacao(formData: FormData) {
  await fluxo(formData, "submit_action", { p_note: campo(formData, "nota") }, "aguardando_validacao");
}
export async function validarAcao(formData: FormData) {
  await fluxo(formData, "validar_acao", {}, "concluida");
}
export async function devolverAcao(formData: FormData) {
  await fluxo(formData, "devolver_acao", { p_motivo: campo(formData, "motivo") ?? "" }, "em_andamento");
}
export async function cancelarAcao(formData: FormData) {
  await fluxo(formData, "cancelar_acao", { p_motivo: campo(formData, "motivo") ?? "" }, "cancelada");
}
export async function reabrirAcao(formData: FormData) {
  await fluxo(formData, "reabrir_acao", { p_motivo: campo(formData, "motivo") ?? "" });
}
export async function reprogramarAcao(formData: FormData) {
  await fluxo(formData, "reprogramar_acao", { p_prazo: campo(formData, "prazo"), p_motivo: campo(formData, "motivo") ?? "" });
}

/** Eficácia pelo servidor (SQL 0060): não eficaz gera ação nova ligada. Sem o SQL, a gravação antiga. */
export async function avaliarEficacia(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), PATH);
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const resultado = String(formData.get("resultado"));
  const { error } = await supabase.rpc("avaliar_eficacia", {
    p_id: id,
    p_resultado: resultado,
    p_obs: campo(formData, "obs") ?? "",
    p_nova_acao: campo(formData, "nova_acao"),
    p_prazo: campo(formData, "nova_prazo"),
  });
  if (semFuncao(error)) {
    const user = await usuarioLogado();
    const { error: e2 } = await supabase
      .from("actions")
      .update({
        efficacy_result: resultado,
        efficacy_notes: campo(formData, "obs"),
        efficacy_checked_at: new Date().toISOString(),
        efficacy_checked_by: user?.id,
      })
      .eq("id", id);
    seErro(volta, e2);
  } else if (error) {
    erro(volta, traduzErro(error.message));
  }
  atualizar();
  redirect(volta);
}

/** Evidência: texto e/ou arquivo (foto, PDF) guardado no bucket "evidencias". */
export async function adicionarEvidencia(formData: FormData) {
  const org = await requireOrg();
  const acao = String(formData.get("id"));
  const volta = String(formData.get("voltar") || PATH);
  const nota = campo(formData, "nota");
  const arquivo = formData.get("arquivo");
  const temArquivo = arquivo instanceof File && arquivo.size > 0;
  if (!nota && !temArquivo) return;
  const supabase = await createClient();
  let caminho: string | null = null;
  if (temArquivo) {
    caminho = `${org.id}/${acao}/${nomeArquivo(arquivo.name)}`;
    const { error } = await supabase.storage.from("evidencias").upload(caminho, arquivo, { contentType: arquivo.type });
    seErro(volta, error);
  }
  const { error } = await supabase.from("action_evidences").insert({
    organization_id: org.id,
    action_id: acao,
    note: nota,
    file_path: caminho,
    file_name: temArquivo ? arquivo.name : null,
  });
  if (error) erro(volta, traduzErro(error.message));
  atualizar();
}

export async function removerEvidencia(formData: FormData) {
  await requireOrg();
  const volta = String(formData.get("voltar") || PATH);
  const supabase = await createClient();
  const { error } = await supabase.from("action_evidences").delete().eq("id", String(formData.get("id")));
  if (error) erro(volta, traduzErro(error.message));
  atualizar();
}
