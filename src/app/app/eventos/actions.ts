"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nomeArquivo } from "@/lib/acoes";
import { campo, seErro, traduzErro } from "@/lib/form";
import { numeroEvento, TIPOS_EVENTO } from "@/lib/eventos";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/eventos";
const ev = (id: string) => `${PATH}/${id}`;

function nota(formData: FormData, nome: string): number | null {
  const n = Number(formData.get(nome));
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}
function inteiro(formData: FormData, nome: string): number | null {
  const v = String(formData.get(nome) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}
function quando(formData: FormData): string | undefined {
  const v = campo(formData, "quando");
  // datetime-local vem sem fuso: interpreta como horário de Brasília
  return v ? new Date(`${v}:00-03:00`).toISOString() : undefined;
}

/** Localização do GPS enviada pelo celular; só vale se latitude e longitude vierem juntas e dentro da faixa. */
function gps(formData: FormData) {
  const lat = Number(String(formData.get("lat") ?? "").trim() || NaN);
  const lng = Number(String(formData.get("lng") ?? "").trim() || NaN);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return {};
  const prec = Math.round(Number(formData.get("precisao")));
  return {
    latitude: Math.round(lat * 1e6) / 1e6,
    longitude: Math.round(lng * 1e6) / 1e6,
    location_accuracy: Number.isFinite(prec) && prec >= 0 ? prec : null,
  };
}

async function subirFotos(orgId: string, eventId: string, formData: FormData) {
  const supabase = await createClient();
  for (const f of formData.getAll("fotos")) {
    if (!(f instanceof File) || f.size === 0) continue;
    const caminho = `${orgId}/eventos/${eventId}/${nomeArquivo(f.name)}`;
    const { error } = await supabase.storage.from("evidencias").upload(caminho, f, { contentType: f.type });
    if (error) return error;
    const { error: e2 } = await supabase
      .from("event_files")
      .insert({ organization_id: orgId, event_id: eventId, file_path: caminho, file_name: f.name });
    if (e2) return e2;
  }
  return null;
}

/** Grava o relato e as fotos. Devolve o id ou a mensagem de erro. */
async function gravarRelato(formData: FormData): Promise<{ id?: string; erro?: string }> {
  const org = await requireOrg();
  const descricao = campo(formData, "descricao");
  if (!descricao) return { erro: "Conte o que aconteceu." };
  const supabase = await createClient();
  const user = await usuarioLogado();
  const { data, error } = await supabase
    .from("events")
    .insert({
      organization_id: org.id,
      kind: String(formData.get("tipo")),
      occurred_at: quando(formData),
      sector_id: campo(formData, "setor"),
      location: campo(formData, "local"),
      description: descricao,
      immediate_action: campo(formData, "imediata"),
      hide_reporter: formData.get("ocultar") === "on",
      reported_by: user?.id,
      ...gps(formData),
    })
    .select("id")
    .single();
  if (error) return { erro: error.message };
  const e2 = await subirFotos(org.id, data!.id, formData);
  if (e2) return { id: data!.id, erro: e2.message };
  return { id: data!.id };
}

/** Relato: usado pela Gestão e pelo Meu EHS. */
export async function relatarEvento(formData: FormData) {
  const volta = String(formData.get("voltar") || PATH);
  const { id, erro } = await gravarRelato(formData);
  if (erro) redirect(`${volta}?erro=${encodeURIComponent(erro)}`);
  revalidatePath(PATH, "layout");
  revalidatePath("/meu", "layout");
  redirect(volta.startsWith("/meu") ? `${volta}?ok=1` : ev(id!));
}

/** Relato guardado no celular sem internet, enviado quando a conexão volta. Não redireciona. */
export async function enviarRelatoGuardado(formData: FormData): Promise<{ ok: boolean; erro?: string }> {
  const { id, erro } = await gravarRelato(formData);
  if (id) {
    revalidatePath(PATH, "layout");
    revalidatePath("/meu", "layout");
  }
  // Com o relato já gravado, uma falha nas fotos não deve gerar o relato de novo.
  return { ok: !!id, erro };
}

export async function salvarEvento(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  // A situação muda só pelos botões do fluxo (SQL 0059). Sem dados médicos e sem CAT (pedido do Raul, 05/12).
  const { error } = await supabase
    .from("events")
    .update({
      kind: String(formData.get("tipo")),
      occurred_at: quando(formData),
      sector_id: campo(formData, "setor"),
      location: campo(formData, "local"),
      description: campo(formData, "descricao") ?? undefined,
      immediate_action: campo(formData, "imediata"),
      severity: nota(formData, "severidade"),
      probability: nota(formData, "probabilidade"),
      risk_type: campo(formData, "tipo_risco"),
      injured_worker_id: campo(formData, "acidentado"),
      lost_days: inteiro(formData, "dias_perdidos"),
      debited_days: inteiro(formData, "dias_debitados"),
      env_aspect: campo(formData, "aspecto"),
      // 0036: o relato original fica guardado; mudar o tipo pede motivo (o banco confere).
      ...(formData.has("motivo_validacao") ? { validation_reason: campo(formData, "motivo_validacao") } : {}),
    })
    .eq("id", id);
  seErro(ev(id), error);
  // Ligações com PT, APR e risco do PGR (SQL 0059): gravadas à parte para a tela funcionar sem o SQL.
  if (formData.has("ligacoes")) {
    const { error: e2 } = await supabase
      .from("events")
      .update({ permit_id: campo(formData, "pt"), apr_id: campo(formData, "apr"), risk_id: campo(formData, "risco") })
      .eq("id", id);
    if (e2 && !/column|schema cache/i.test(e2.message)) seErro(ev(id), e2);
  }
  revalidatePath(PATH, "layout");
}

const semFuncao = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === "PGRST202" || /could not find the function/i.test(e.message));

/** Muda a situação pelo servidor (SQL 0059). Sem o SQL, cai na gravação antiga da situação. */
async function fluxo(formData: FormData, funcao: string, args: Record<string, unknown>, antigo?: { status: string; notas?: string }) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.rpc(funcao, { p_id: id, ...args });
  if (semFuncao(error)) {
    if (!antigo) redirect(`${ev(id)}?erro=${encodeURIComponent("Esta ação precisa do SQL 0059 rodado no banco.")}`);
    const fim = ["concluido", "cancelado"].includes(antigo!.status);
    const { error: e2 } = await supabase
      .from("events")
      .update({ status: antigo!.status, closed_at: fim ? new Date().toISOString() : null })
      .eq("id", id);
    seErro(ev(id), e2);
  } else if (error) {
    redirect(`${ev(id)}?erro=${encodeURIComponent(traduzErro(error.message))}`);
  }
  revalidatePath(PATH, "layout");
  redirect(ev(id));
}

export async function analisarEvento(formData: FormData) {
  await fluxo(formData, "analisar_evento", {}, { status: "em_analise" });
}
export async function investigarEvento(formData: FormData) {
  await fluxo(formData, "investigar_evento", {}, { status: "em_investigacao" });
}
export async function concluirEvento(formData: FormData) {
  await fluxo(formData, "concluir_evento", { p_notes: campo(formData, "notas") }, { status: "concluido" });
}
export async function cancelarEvento(formData: FormData) {
  await fluxo(formData, "cancelar_evento", { p_motivo: campo(formData, "motivo") ?? "" }, { status: "cancelado" });
}
export async function reabrirEvento(formData: FormData) {
  await fluxo(formData, "reabrir_evento", { p_motivo: campo(formData, "motivo") ?? "" });
}

export async function anexarFotos(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  seErro(ev(id), await subirFotos(org.id, id, formData));
  revalidatePath(ev(id));
}

export async function salvarInvestigacao(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const concluir = formData.get("concluida") === "on";
  const { error } = await supabase.from("event_investigations").upsert({
    event_id: id,
    organization_id: org.id,
    method: String(formData.get("metodo")),
    team: campo(formData, "equipe"),
    summary: campo(formData, "conclusao"),
    concluded_at: concluir ? new Date().toISOString() : null,
  });
  seErro(ev(id), error);
  // Abrir a investigação leva o evento a "Em investigação" (pelo servidor no SQL 0059; sem ele, gravação direta).
  const { data: atual } = await supabase.from("events").select("status").eq("id", id).maybeSingle();
  if (atual && ["relatado", "em_analise"].includes(atual.status)) {
    const { error: e2 } = await supabase.rpc("investigar_evento", { p_id: id });
    if (semFuncao(e2)) await supabase.from("events").update({ status: "em_investigacao" }).eq("id", id);
  }
  revalidatePath(PATH, "layout");
}

export async function adicionarCausa(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const descricao = campo(formData, "descricao");
  if (!descricao) return;
  const supabase = await createClient();
  const { count } = await supabase.from("event_causes").select("id", { count: "exact", head: true }).eq("event_id", id);
  const { error } = await supabase.from("event_causes").insert({
    organization_id: org.id,
    event_id: id,
    parent_id: campo(formData, "pai"),
    category: campo(formData, "categoria"),
    description: descricao,
    is_root: formData.get("raiz") === "on",
    position: (count ?? 0) + 1,
  });
  seErro(ev(id), error);
  revalidatePath(ev(id));
}

export async function alternarRaiz(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("evento"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("event_causes")
    .update({ is_root: formData.get("raiz") !== "true" })
    .eq("id", String(formData.get("id")));
  seErro(ev(id), error);
  revalidatePath(ev(id));
}

export async function removerCausa(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("evento"));
  const supabase = await createClient();
  const { error } = await supabase.from("event_causes").delete().eq("id", String(formData.get("id")));
  seErro(ev(id), error);
  revalidatePath(ev(id));
}

/** Plano do evento (um por evento), criado na primeira ação. */
async function planoDoEvento(orgId: string, eventId: string) {
  const supabase = await createClient();
  const { data: existente } = await supabase
    .from("action_plans")
    .select("id")
    .eq("origin", "ocorrencia")
    .eq("origin_ref", eventId)
    .limit(1)
    .maybeSingle();
  if (existente) return existente.id as string;
  const { data: e } = await supabase.from("events").select("number, kind, description").eq("id", eventId).single();
  const { data, error } = await supabase
    .from("action_plans")
    .insert({
      organization_id: orgId,
      origin: "ocorrencia",
      origin_ref: eventId,
      title: `${numeroEvento(e!.number)} · ${TIPOS_EVENTO[e!.kind].nome}: ${e!.description.slice(0, 60)}`,
    })
    .select("id")
    .single();
  seErro(ev(eventId), error);
  return data!.id as string;
}

export async function criarAcaoEvento(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("evento"));
  const acao = campo(formData, "acao");
  if (!acao) redirect(`${ev(id)}?erro=${encodeURIComponent("Escreva a ação.")}`);
  const causa = campo(formData, "causa");
  const supabase = await createClient();
  const plano = await planoDoEvento(org.id, id);
  const { data, error } = await supabase
    .from("actions")
    .insert({
      organization_id: org.id,
      plan_id: plano,
      origin: "ocorrencia",
      origin_ref: id,
      problem: String(formData.get("problema") || "Causa do evento"),
      action: acao,
      responsible_id: campo(formData, "responsavel"),
      due_date: campo(formData, "prazo"),
    })
    .select("id")
    .single();
  seErro(ev(id), error);
  if (causa) await supabase.from("event_causes").update({ action_id: data!.id }).eq("id", causa);
  revalidatePath(ev(id));
  revalidatePath("/app/acoes", "layout");
}
