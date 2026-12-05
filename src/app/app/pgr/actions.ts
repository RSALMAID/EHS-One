"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { lerMatriz, matrizPadrao, SITUACAO_RISCO } from "@/lib/matriz";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/pgr";

export async function adicionarProcesso(formData: FormData) {
  const org = await requireOrg();
  const nome = campo(formData, "nome");
  const setor = campo(formData, "setor");
  if (!nome || !setor) return;
  const supabase = await createClient();
  const { error } = await supabase.from("processes").insert({ organization_id: org.id, sector_id: setor, name: nome });
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function adicionarAtividade(formData: FormData) {
  const org = await requireOrg();
  const nome = campo(formData, "nome");
  const processo = campo(formData, "processo");
  if (!nome || !processo) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("activities")
    .insert({ organization_id: org.id, process_id: processo, name: nome, description: campo(formData, "descricao") });
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function removerProcesso(formData: FormData) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("processes").delete().eq("id", String(formData.get("id")));
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function removerAtividade(formData: FormData) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("activities").delete().eq("id", String(formData.get("id")));
  seErro(PATH, error);
  revalidatePath(PATH);
}

function nota(formData: FormData, nome: string): number | null {
  const n = Number(formData.get(nome));
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

export async function salvarRisco(formData: FormData) {
  const org = await requireOrg();
  const atividade = String(formData.get("atividade"));
  const path = `${PATH}/atividade/${atividade}`;
  const id = campo(formData, "id");
  const severidade = nota(formData, "severidade");
  const probabilidade = nota(formData, "probabilidade");
  const perigo = campo(formData, "perigo");
  if (!severidade || !probabilidade || !perigo) {
    redirect(`${path}?erro=${encodeURIComponent("Preencha perigo, severidade e probabilidade.")}`);
  }
  const supabase = await createClient();
  const matriz = await lerMatriz(supabase, org.id);
  const cabe = (n: number | null) => n === null || n <= matriz.size;
  if (![severidade, probabilidade, nota(formData, "sev_residual"), nota(formData, "prob_residual")].every(cabe)) {
    redirect(`${path}?erro=${encodeURIComponent(`Na matriz ${matriz.size}x${matriz.size}, use valores de 1 a ${matriz.size}.`)}`);
  }
  const situacao = String(formData.get("situacao") ?? "ativo");
  const dados = {
    organization_id: org.id,
    activity_id: atividade,
    risk_type: String(formData.get("tipo")),
    hazard: perigo,
    source: campo(formData, "fonte"),
    possible_harm: campo(formData, "dano"),
    exposed_count: Number(formData.get("expostos")) || null,
    severity: severidade,
    probability: probabilidade,
    existing_controls: campo(formData, "controles"),
    residual_severity: nota(formData, "sev_residual"),
    residual_probability: nota(formData, "prob_residual"),
  };
  // Campos do SQL 0055: se ainda não rodou, grava sem eles.
  const novos = {
    status: situacao in SITUACAO_RISCO ? situacao : "ativo",
    additional_controls: campo(formData, "controles_adicionais"),
    matrix_size: matriz.size,
  };
  const gravar = (d: typeof dados | (typeof dados & typeof novos)) =>
    id
      ? supabase.from("risks").update(d).eq("id", id).select("id").single()
      : supabase.from("risks").insert(d).select("id").single();
  let { data, error } = await gravar({ ...dados, ...novos });
  if (error && /matrix_size|additional_controls|status/.test(error.message) && /column|schema cache/i.test(error.message)) {
    ({ data, error } = await gravar(dados));
  }
  seErro(path, error);

  const riscoId = data!.id as string;
  const cargos = formData.getAll("cargos").map(String).filter(Boolean);
  const { error: e1 } = await supabase.from("risk_job_roles").delete().eq("risk_id", riscoId);
  seErro(path, e1);
  if (cargos.length) {
    const { error: e2 } = await supabase
      .from("risk_job_roles")
      .insert(cargos.map((c) => ({ risk_id: riscoId, job_role_id: c, organization_id: org.id })));
    seErro(path, e2);
  }
  // EPIs que controlam o risco (SQL 0056); só mexe se o formulário mostrou a lista.
  if (formData.get("epis_ok") === "1") {
    const epis = formData.getAll("epis").map(String).filter(Boolean);
    const { error: e3 } = await supabase.from("ppe_risks").delete().eq("risk_id", riscoId);
    seErro(path, e3);
    if (epis.length) {
      const { error: e4 } = await supabase
        .from("ppe_risks")
        .insert(epis.map((p) => ({ risk_id: riscoId, ppe_item_id: p, organization_id: org.id })));
      seErro(path, e4);
    }
  }
  revalidatePath(path);
  redirect(path);
}

export async function removerRisco(formData: FormData) {
  await requireOrg();
  const path = `${PATH}/atividade/${String(formData.get("atividade"))}`;
  const supabase = await createClient();
  const { error } = await supabase.from("risks").delete().eq("id", String(formData.get("id")));
  seErro(path, error);
  revalidatePath(path);
}

export async function validarRisco(formData: FormData) {
  await requireOrg();
  const path = `${PATH}/atividade/${String(formData.get("atividade"))}`;
  const supabase = await createClient();
  const user = await usuarioLogado();
  const { error } = await supabase
    .from("risks")
    .update({ validated_by: user?.id ?? null, validated_at: new Date().toISOString() })
    .eq("id", String(formData.get("id")));
  seErro(path, error);
  revalidatePath(path);
}

/** Cria uma ação na Central de Ações ligada ao risco. */
export async function criarAcaoDoRisco(formData: FormData) {
  const org = await requireOrg();
  const path = `${PATH}/atividade/${String(formData.get("atividade"))}`;
  const acao = campo(formData, "acao");
  if (!acao) return;
  const supabase = await createClient();
  const { error } = await supabase.from("actions").insert({
    organization_id: org.id,
    origin: "pgr",
    origin_ref: String(formData.get("risco")),
    problem: String(formData.get("problema") ?? "Risco do PGR"),
    action: acao,
    due_date: campo(formData, "prazo"),
  });
  seErro(path, error);
  revalidatePath(path);
  revalidatePath("/app/acoes");
}

/** Salva a matriz de risco da empresa (3x3, 4x4 ou 5x5). */
export async function salvarMatriz(formData: FormData) {
  const org = await requireOrg();
  const path = `${PATH}/matriz`;
  if (!ehAdministrador(org.role)) redirect(path);
  const tamanho = Number(formData.get("tamanho"));
  if (![3, 4, 5].includes(tamanho)) redirect(`${path}?erro=${encodeURIComponent("Escolha 3x3, 4x4 ou 5x5.")}`);
  const padrao = matrizPadrao(tamanho);
  const nomes = (prefixo: string, base: string[]) =>
    base.map((b, i) => String(formData.get(`${prefixo}${i + 1}`) ?? "").trim() || b);
  const faixas = [0, 1, 2, 3]
    .map((i) => ({ nome: String(formData.get(`faixa_nome${i}`) ?? "").trim(), min: Number(formData.get(`faixa_min${i}`)) }))
    .filter((f) => f.nome && Number.isInteger(f.min) && f.min > 0);
  const supabase = await createClient();
  const { error } = await supabase.from("risk_matrices").upsert({
    organization_id: org.id,
    size: tamanho,
    severity_labels: nomes("sev", padrao.severity_labels),
    probability_labels: nomes("prob", padrao.probability_labels),
    bands: faixas,
  });
  seErro(path, error);
  revalidatePath(PATH, "layout");
  redirect(`${path}?ok=1`);
}

/** Publica uma revisão do inventário (cópia fixa). */
export async function publicarRevisao(formData: FormData) {
  const org = await requireOrg();
  const path = `${PATH}/revisoes`;
  if (!ehAdministrador(org.role)) redirect(path);
  const motivo = campo(formData, "motivo");
  if (!motivo) redirect(`${path}?erro=${encodeURIComponent("Escreva o motivo da revisão.")}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("publicar_revisao_pgr", { p_org: org.id, p_motivo: motivo });
  seErro(path, error);
  revalidatePath(path);
  redirect(`${path}?ok=${data}`);
}
