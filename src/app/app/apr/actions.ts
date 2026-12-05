"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { checklistPadrao, deLocal, ENCERRAMENTO_PT, PERGUNTAS_REVISAO, TIPOS_PT } from "@/lib/apr";
import { type ConteudoApr, type ConteudoPt, modeloDaBiblioteca } from "@/lib/biblioteca";
import { type Blocos, type FotoBloqueio, FOTO_BLOQUEIO_BYTES, FOTOS_BLOQUEIO_MAX, bloqueantes, lerBloco, lerPerigo, pendencias, PERIGOS } from "@/lib/aprBlocos";
import { campo, seErro, traduzErro, voltaSegura } from "@/lib/form";
import { lerMatriz } from "@/lib/matriz";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

// Usadas pela Gestão (/app/apr, /app/pt) e pelo Meu EHS (/meu/apr, /meu/pt).
// O campo "voltar" diz para onde ir depois; o banco decide quem pode o quê.

const erro = (volta: string, msg: string): never => redirect(`${volta}?erro=${encodeURIComponent(msg)}`);
const ok = (volta: string) => {
  revalidatePath(volta);
  redirect(volta);
};

function nota(formData: FormData, nome: string) {
  const n = Number(formData.get(nome));
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
}

async function usuario() {
  const supabase = await createClient();
  const user = await usuarioLogado();
  if (!user) redirect("/entrar");
  return { supabase, user };
}

/* ---------------- APR ---------------- */

/** Campos do cabeçalho que vêm do formulário (criar e editar). */
function cabecalhoApr(formData: FormData) {
  return {
    sector_id: campo(formData, "setor"),
    location: campo(formData, "local"),
    description: campo(formData, "descricao"),
    equipment_tag: campo(formData, "ativo"),
    window_start: deLocal(campo(formData, "janela_inicio")),
    window_end: null, // vigência só tem a data de início (pedido do Raul, 04/12)
    simultaneous_activities: campo(formData, "simultaneas"),
    interfaces: campo(formData, "interfaces"),
  };
}

/** Campos de uma etapa (adicionar e editar). */
function dadosEtapa(formData: FormData) {
  return {
    step: campo(formData, "etapa"),
    hazard: campo(formData, "perigo"),
    harm: campo(formData, "dano"),
    exposed: campo(formData, "expostos"),
    controls: campo(formData, "controles"),
    additional_controls: campo(formData, "adicionais"),
    implement_owner_id: campo(formData, "implementa"),
    verify_owner_id: campo(formData, "verifica"),
    evidence_before_start: campo(formData, "evidencia"),
    severity: nota(formData, "severidade"),
    probability: nota(formData, "probabilidade"),
    residual_severity: nota(formData, "severidade_residual"),
    residual_probability: nota(formData, "probabilidade_residual"),
    stop_condition: campo(formData, "parada"),
  };
}

export async function criarApr(formData: FormData) {
  const org = await requireOrg();
  const base = voltaSegura(formData.get("voltar"), "/app/apr");
  const codigo = campo(formData, "modelo");
  const modelo = codigo ? await modeloDaBiblioteca<ConteudoApr>("apr", codigo) : null;
  const titulo = campo(formData, "titulo") ?? modelo?.title ?? null;
  if (!titulo) erro(base, "Diga qual é a tarefa.");
  const { supabase, user } = await usuario();
  const { data, error } = await supabase
    .from("aprs")
    .insert({
      organization_id: org.id,
      title: titulo,
      ...cabecalhoApr(formData),
      planned_on: campo(formData, "data") ?? undefined,
      created_by: user.id,
    })
    .select("id")
    .single();
  seErro(base, error);
  if (modelo?.content.etapas?.length) {
    // A APR usa a matriz da empresa (3x3, 4x4 ou 5x5): as notas do modelo ficam dentro do tamanho dela.
    const tam = (await lerMatriz(supabase, org.id)).size;
    const { error: e2 } = await supabase.from("apr_steps").insert(
      modelo.content.etapas.map((e, i) => ({
        organization_id: org.id,
        apr_id: data!.id,
        position: i + 1,
        step: e.etapa,
        hazard: e.perigo,
        harm: e.dano,
        severity: Math.min(e.severidade, tam),
        probability: Math.min(e.probabilidade, tam),
        controls: e.controles,
      })),
    );
    seErro(`${base}/${data!.id}`, e2);
  }
  if (org.workerId) {
    await supabase
      .from("task_signatures")
      .insert({ organization_id: org.id, apr_id: data!.id, worker_id: org.workerId, role: "responsavel" });
  }
  revalidatePath(base);
  redirect(`${base}/${data!.id}/montar`);
}

export async function adicionarEtapa(formData: FormData) {
  const org = await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const d = dadosEtapa(formData);
  if (!d.step || !d.hazard || !d.controls || !d.severity || !d.probability) {
    erro(volta, "Preencha a etapa, o perigo, a severidade, a probabilidade e as medidas de controle.");
  }
  const { supabase } = await usuario();
  const aprId = String(formData.get("apr"));
  const { data: ultima } = await supabase
    .from("apr_steps")
    .select("position")
    .eq("apr_id", aprId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("apr_steps")
    .insert({ organization_id: org.id, apr_id: aprId, position: (ultima?.position ?? 0) + 1, ...d });
  seErro(volta, error);
  ok(volta);
}

/** Edita uma etapa. Etapa editada volta a "pendente" (o banco marca) até a próxima aprovação. */
export async function editarEtapa(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const d = dadosEtapa(formData);
  if (!d.step || !d.hazard || !d.controls || !d.severity || !d.probability) {
    erro(volta, "Preencha a etapa, o perigo, a severidade, a probabilidade e as medidas de controle.");
  }
  const { supabase } = await usuario();
  const { data, error } = await supabase.from("apr_steps").update(d).eq("id", String(formData.get("id"))).select("id");
  seErro(volta, error);
  if (!data?.length) erro(volta, "Sem permissão para alterar esta etapa.");
  ok(volta);
}

/** Cabeçalho: janela, ativo, executante, atividades simultâneas e interfaces. */
export async function salvarCabecalhoApr(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const titulo = campo(formData, "titulo");
  if (!titulo) erro(volta, "Diga qual é a tarefa.");
  const { supabase } = await usuario();
  const { data, error } = await supabase
    .from("aprs")
    .update({ title: titulo, planned_on: campo(formData, "data") ?? undefined, ...cabecalhoApr(formData) })
    .eq("id", String(formData.get("id")))
    .select("id");
  seErro(volta, error);
  if (!data?.length) erro(volta, "Sem permissão para alterar esta APR.");
  ok(volta);
}

/** Um passo do assistente da APR: grava o cabeçalho e o bloco "geral" (passo 1) ou um bloco (passos 2, 3, 5 e 6) e vai ao próximo. */
export async function salvarPassoApr(formData: FormData) {
  const org = await requireOrg();
  const base = formData.get("base") === "/meu" ? "/meu" : "/app";
  const id = String(formData.get("id"));
  const passo = Number(formData.get("passo"));
  const volta = voltaSegura(`${base}/apr/${id}/montar`, "/app/apr");
  const { supabase } = await usuario();
  const bloco = lerBloco(passo, formData);
  if (!bloco) return erroPasso(volta, passo, "Passo desconhecido.");
  const { data: atual, error: e0 } = await supabase.from("aprs").select("blocos, title, description, location").eq("id", id).maybeSingle();
  seErro(volta, e0);
  if (!atual) return erroPasso(volta, passo, "Sem permissão para alterar esta APR.");
  const blocos = { ...(atual.blocos as Blocos), [bloco[0]]: bloco[1] } as Blocos;
  if (passo === 6 && blocos.energias) {
    // Fotos do bloqueio: mantém as já anexadas (menos as marcadas para tirar) e sobe as novas.
    const tirar = new Set(formData.getAll("remover_foto").map(String));
    const fotos: FotoBloqueio[] = ((atual.blocos as Blocos).energias?.fotos ?? []).filter((f) => !tirar.has(f.caminho));
    if (blocos.energias.precisa) {
      for (const [i, arq] of formData.getAll("fotos").entries()) {
        if (!(arq instanceof File) || arq.size === 0) continue;
        if (fotos.length >= FOTOS_BLOQUEIO_MAX) return erroPasso(volta, passo, `No máximo ${FOTOS_BLOQUEIO_MAX} fotos do bloqueio.`);
        if (!arq.type.startsWith("image/")) return erroPasso(volta, passo, "A evidência do bloqueio deve ser uma foto (imagem).");
        if (arq.size > FOTO_BLOQUEIO_BYTES) return erroPasso(volta, passo, "Foto grande demais (máximo 8 MB).");
        const ext = (arq.name.split(".").pop() ?? "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "jpg";
        const caminho = `${org.id}/apr/${id}/bloqueio-${Date.now()}-${i}.${ext}`;
        const { error: e1 } = await supabase.storage.from("evidencias").upload(caminho, arq, { contentType: arq.type });
        if (e1) return erroPasso(volta, passo, `A foto não subiu: ${e1.message}`);
        fotos.push({ caminho, nome: arq.name.slice(0, 120) });
      }
    }
    blocos.energias.fotos = blocos.energias.precisa ? fotos : [];
  }
  if (passo === 5 && blocos.epis) {
    // EPIs do cadastro da empresa: guarda nome, CA e validade do CA no dia (o CA vencido só gera aviso).
    const ids = formData.getAll("epi_cadastro").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    const { data: itens } = ids.length
      ? await supabase.from("ppe_items").select("id, name, ca_number, ca_valid_until").eq("organization_id", org.id).in("id", ids)
      : { data: [] };
    blocos.epis.cadastro = (itens ?? []).map((i) => ({ id: i.id, nome: i.name, ca: i.ca_number, validade: i.ca_valid_until }));
  }
  let mudanca: Record<string, unknown> = { blocos };
  let cab = atual;
  if (passo === 1) {
    const titulo = campo(formData, "titulo");
    mudanca = { title: titulo ?? atual.title, planned_on: campo(formData, "data") ?? undefined, ...cabecalhoApr(formData), blocos };
    cab = { ...atual, title: titulo, description: campo(formData, "descricao"), location: campo(formData, "local") };
  }
  const faltas = bloqueantes(pendencias(cab, blocos)[passo] ?? []);
  if (faltas.length) return erroPasso(volta, passo, faltas.join(" "));
  const { data, error } = await supabase.from("aprs").update(mudanca).eq("id", id).select("id");
  if (error) return erroPasso(volta, passo, traduzErro(error.message));
  if (!data?.length) return erroPasso(volta, passo, "Sem permissão para alterar esta APR.");
  revalidatePath(`${base}/apr/${id}`);
  redirect(`${volta}?passo=${Math.min(passo + 1, 7)}`);
}

/** Um perigo por vez (aba Perigos): grava a resposta e vai ao próximo perigo (ou à aba EPI no último). */
export async function salvarPerigoApr(formData: FormData) {
  await requireOrg();
  const base = formData.get("base") === "/meu" ? "/meu" : "/app";
  const id = String(formData.get("id"));
  const perigo = String(formData.get("perigo"));
  const volta = voltaSegura(`${base}/apr/${id}/montar`, "/app/apr");
  const aqui = `${volta}?passo=4&perigo=${perigo}`;
  const { supabase } = await usuario();
  const resposta = lerPerigo(perigo, formData);
  if (!resposta) return erroPerigo(aqui, "Responda Sim ou Não.");
  const { data: atual, error: e0 } = await supabase.from("aprs").select("blocos").eq("id", id).maybeSingle();
  seErro(volta, e0);
  if (!atual) return erroPerigo(aqui, "Sem permissão para alterar esta APR.");
  const blocos = { ...(atual.blocos as Blocos) } as Blocos;
  blocos.perigos = { ...(blocos.perigos ?? {}), [perigo]: resposta };
  const faltas = pendencias({ title: "x", description: "x", location: "x" }, blocos)[4].filter((m) => m.startsWith(`${PERIGOS.find((p) => p.id === perigo)?.nome}:`));
  if (faltas.length) return erroPerigo(aqui, faltas.join(" "));
  const { data, error } = await supabase.from("aprs").update({ blocos }).eq("id", id).select("id");
  if (error) return erroPerigo(aqui, error.message);
  if (!data?.length) return erroPerigo(aqui, "Sem permissão para alterar esta APR.");
  revalidatePath(`${base}/apr/${id}`);
  const i = PERIGOS.findIndex((p) => p.id === perigo);
  const proximo = PERIGOS[i + 1];
  if (proximo) redirect(`${volta}?passo=4&perigo=${proximo.id}`);
  const aberto = PERIGOS.find((p) => !blocos.perigos?.[p.id]);
  if (aberto) redirect(`${volta}?passo=4&perigo=${aberto.id}&erro=${encodeURIComponent("Ainda falta responder " + aberto.nome + ".")}`);
  redirect(`${volta}?passo=5`);
}

const erroPerigo = (aqui: string, msg: string): never => redirect(`${aqui}&erro=${encodeURIComponent(msg)}`);

const erroPasso = (volta: string, passo: number, msg: string): never =>
  redirect(`${volta}?passo=${passo}&erro=${encodeURIComponent(msg)}`);

/** Finaliza a APR: abas completas e assinatura do Emissor e do Responsável (a regra fica no banco). */
export async function finalizarApr(formData: FormData) {
  await requireOrg();
  const base = formData.get("base") === "/meu" ? "/meu" : "/app";
  const id = String(formData.get("id"));
  const volta = voltaSegura(`${base}/apr/${id}`, "/app/apr");
  const { supabase } = await usuario();
  const { error } = await supabase.rpc("finalize_apr", { p_id: id });
  if (error) return redirect(`${volta}/montar?passo=7&erro=${encodeURIComponent(error.message)}`);
  revalidatePath(volta);
  redirect(volta);
}

export async function removerEtapa(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const { supabase } = await usuario();
  const { error } = await supabase.from("apr_steps").delete().eq("id", String(formData.get("id")));
  seErro(volta, error);
  ok(volta);
}

/** Envia para revisão (aguardando as assinaturas do Emissor e do Responsável). */
export async function enviarApr(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const id = String(formData.get("id"));
  const { supabase } = await usuario();
  const { error } = await supabase.rpc("enviar_apr", { p_id: id });
  if (!semFuncao(error)) {
    if (error) erro(volta, traduzErro(error.message));
    ok(volta);
  }
  // Regra antiga, só enquanto o SQL 0057 não foi rodado.
  const { count } = await supabase.from("apr_steps").select("id", { count: "exact", head: true }).eq("apr_id", id);
  if (!count) erro(volta, "Inclua pelo menos uma etapa antes de enviar.");
  const { data, error: e2 } = await supabase
    .from("aprs")
    .update({ status: "aguardando_aprovacao" })
    .eq("id", id)
    .in("status", ["rascunho", "reprovada"])
    .select("id");
  seErro(volta, e2);
  if (!data?.length) erro(volta, "Esta APR não pode mais ser enviada.");
  ok(volta);
}

/** Chama uma função do fluxo da APR (SQL 0057). */
async function fluxo(formData: FormData, funcao: string, args: Record<string, unknown> = {}) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const { supabase } = await usuario();
  const { error } = await supabase.rpc(funcao, { p_id: String(formData.get("id")), ...args });
  if (semFuncao(error)) erro(volta, "Esta ação precisa do SQL 0057 rodado no banco.");
  if (error) erro(volta, traduzErro(error.message));
  ok(volta);
}

export async function voltarRascunhoApr(formData: FormData) {
  await fluxo(formData, "voltar_apr_rascunho");
}

/** Inicia a execução: APR aprovada, dentro da validade e com toda a equipe assinada (a regra fica no banco). */
export async function iniciarApr(formData: FormData) {
  await fluxo(formData, "iniciar_apr");
}

export async function cancelarApr(formData: FormData) {
  await fluxo(formData, "cancelar_apr", { p_motivo: campo(formData, "motivo") ?? "" });
}

/** Traz riscos do PGR para a APR: cada um vira uma etapa editável, ligada ao risco de origem. */
export async function trazerRiscosPgr(formData: FormData) {
  const org = await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const aprId = String(formData.get("apr"));
  const ids = formData.getAll("risco").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  if (!ids.length) erro(volta, "Marque ao menos um risco do PGR.");
  const { supabase } = await usuario();
  const [{ data: riscos, error }, { data: extras }, { data: tamanho }, { data: ultima }] = await Promise.all([
    supabase
      .from("risks")
      .select("id, hazard, possible_harm, severity, probability, existing_controls, residual_severity, residual_probability, activities(name)")
      .eq("organization_id", org.id)
      .in("id", ids),
    supabase.from("risks").select("id, additional_controls").in("id", ids),
    supabase.from("aprs").select("matrix_size").eq("id", aprId).maybeSingle(),
    supabase.from("apr_steps").select("position").eq("apr_id", aprId).order("position", { ascending: false }).limit(1).maybeSingle(),
  ]);
  seErro(volta, error);
  const tam = (tamanho as { matrix_size?: number } | null)?.matrix_size ?? 5;
  const adicionais = new Map(((extras ?? []) as { id: string; additional_controls: string | null }[]).map((r) => [r.id, r.additional_controls]));
  const nota = (n: number | null) => (n ? Math.min(n, tam) : null);
  const linhas = ((riscos ?? []) as unknown as {
    id: string; hazard: string; possible_harm: string | null; severity: number; probability: number; existing_controls: string | null;
    residual_severity: number | null; residual_probability: number | null; activities: { name: string } | null;
  }[]).map((r, i) => ({
    organization_id: org.id,
    apr_id: aprId,
    position: (ultima?.position ?? 0) + i + 1,
    step: r.activities?.name ?? "Atividade do PGR",
    hazard: r.hazard,
    harm: r.possible_harm,
    severity: nota(r.severity)!,
    probability: nota(r.probability)!,
    controls: r.existing_controls?.trim() || "Definir os controles desta etapa",
    additional_controls: adicionais.get(r.id) ?? null,
    residual_severity: nota(r.residual_severity),
    residual_probability: nota(r.residual_probability),
    risk_id: r.id,
  }));
  if (!linhas.length) erro(volta, "Riscos não encontrados no PGR desta empresa.");
  let { error: e2 } = await supabase.from("apr_steps").insert(linhas);
  if (e2 && /risk_id|schema cache/i.test(e2.message)) {
    // Sem o SQL 0057 a etapa entra sem a ligação com o risco.
    const semLigacao = linhas.map((l) => {
      const c: Partial<typeof l> = { ...l };
      delete c.risk_id;
      return c;
    });
    ({ error: e2 } = await supabase.from("apr_steps").insert(semLigacao));
  }
  seErro(volta, e2);
  ok(volta);
}

/** Validade da APR em horas, definida pela empresa (proprietário ou Profissional EHS). */
export async function salvarValidadeApr(formData: FormData) {
  const org = await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const horas = Number(formData.get("horas"));
  if (!Number.isInteger(horas) || horas < 1 || horas > 720) erro(volta, "A validade vai de 1 a 720 horas.");
  const { supabase } = await usuario();
  const { error } = await supabase
    .from("apr_settings")
    .upsert({ organization_id: org.id, validity_hours: horas, updated_at: new Date().toISOString() }, { onConflict: "organization_id" });
  if (error && /apr_settings|schema cache/i.test(error.message)) erro(volta, "A validade da APR precisa do SQL 0057 rodado no banco.");
  seErro(volta, error);
  ok(volta);
}

/** Nova revisão de uma APR aprovada: quatro perguntas, motivo e etapas afetadas. */
export async function novaRevisaoApr(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const respostas: Record<string, { resposta: boolean; justificativa: string | null }> = {};
  for (const [k] of PERGUNTAS_REVISAO) {
    const r = formData.get(`q_${k}`);
    if (r !== "sim" && r !== "nao") erro(volta, "Responda as quatro perguntas da revisão.");
    respostas[k] = { resposta: r === "sim", justificativa: campo(formData, `j_${k}`) };
  }
  const { supabase } = await usuario();
  const { error } = await supabase.rpc("start_apr_revision", {
    p_id: String(formData.get("id")),
    p_reason: campo(formData, "motivo") ?? "",
    p_answers: respostas,
    p_affected: formData.getAll("afetada").map(String),
  });
  seErro(volta, error);
  ok(volta);
}

/** Entrega da tarefa: registra local seguro, área limpa e quem recebeu, e encerra a APR (a regra fica no banco). */
export async function entregarApr(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const { supabase } = await usuario();
  const { error } = await supabase.rpc("deliver_apr", {
    p_id: String(formData.get("id")),
    p_local_seguro: formData.get("local_seguro") === "on",
    p_area_limpa: formData.get("area_limpa") === "on",
    p_recebido_por: String(formData.get("recebido_por") ?? ""),
  });
  if (error) return erro(volta, error.message);
  ok(volta);
}

export async function excluirApr(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr/x");
  const lista = volta.replace(/\/[^/]+$/, "");
  const { supabase } = await usuario();
  const { error } = await supabase.from("aprs").delete().eq("id", String(formData.get("id")));
  seErro(volta, error);
  ok(lista);
}

/* ---------------- Participantes e assinatura (APR e PT) ---------------- */

export async function adicionarParticipante(formData: FormData) {
  const org = await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const trabalhador = campo(formData, "trabalhador");
  if (!trabalhador) erro(volta, "Escolha o trabalhador.");
  const { supabase } = await usuario();
  const { error } = await supabase.from("task_signatures").insert({
    organization_id: org.id,
    apr_id: campo(formData, "apr"),
    permit_id: campo(formData, "pt"),
    worker_id: trabalhador,
    role: String(formData.get("papel") || "executante"),
  });
  if (error?.code === "23505") erro(volta, "Esta pessoa já está na lista.");
  seErro(volta, error);
  ok(volta);
}

export async function removerParticipante(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/apr");
  const { supabase } = await usuario();
  const { error } = await supabase.from("task_signatures").delete().eq("id", String(formData.get("id")));
  seErro(volta, error);
  ok(volta);
}

/** O próprio trabalhador assina, logado no celular. */
export async function assinarTarefa(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/meu/apr");
  const { supabase } = await usuario();
  const aparelho = (await headers()).get("user-agent");
  const { data, error } = await supabase.rpc("sign_task", {
    p_signature: String(formData.get("id")),
    p_device: aparelho,
  });
  seErro(volta, error);
  if (!data) erro(volta, "Não foi possível assinar: a assinatura já foi feita ou não é sua.");
  ok(volta);
}

/* ---------------- PT ---------------- */

export async function criarPt(formData: FormData) {
  const org = await requireOrg();
  const base = voltaSegura(formData.get("voltar"), "/app/pt");
  const tipo = String(formData.get("tipo"));
  const descricao = campo(formData, "descricao");
  const inicio = deLocal(campo(formData, "inicio"));
  const fim = deLocal(campo(formData, "fim"));
  if (!TIPOS_PT[tipo] || !descricao || !inicio || !fim) erro(base, "Preencha o tipo, o serviço, o início e o fim.");
  if (fim! <= inicio!) erro(base, "O fim precisa ser depois do início.");
  if (!campo(formData, "apr")) erro(base, "Escolha a APR da PT: toda PT precisa de uma APR aprovada e válida.");
  const { supabase, user } = await usuario();
  const { data, error } = await supabase
    .from("work_permits")
    .insert({
      organization_id: org.id,
      kind: tipo,
      apr_id: campo(formData, "apr"),
      sector_id: campo(formData, "setor"),
      location: campo(formData, "local"),
      description: descricao,
      valid_from: inicio,
      valid_until: fim,
      requested_by: user.id,
    })
    .select("id")
    .single();
  seErro(base, error);
  const id = data!.id;
  // Checklist da Biblioteca EHS One para o tipo (0022); sem ela, o padrão do sistema.
  const modelo = await modeloDaBiblioteca<ConteudoPt>("pt", `PT-${tipo.toUpperCase()}`);
  const perguntas = modelo?.content.checklist?.length ? modelo.content.checklist : checklistPadrao(tipo);
  const { error: e2 } = await supabase.from("permit_checks").insert(
    perguntas.map((q, i) => ({ organization_id: org.id, permit_id: id, position: i + 1, question: q })),
  );
  seErro(`${base}/${id}`, e2);
  if (org.workerId) {
    await supabase
      .from("task_signatures")
      .insert({ organization_id: org.id, permit_id: id, worker_id: org.workerId, role: "responsavel" });
  }
  revalidatePath(base);
  redirect(`${base}/${id}`);
}

export async function responderChecklist(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const { supabase } = await usuario();
  for (const [chave, valor] of formData.entries()) {
    if (!chave.startsWith("r_") || !["sim", "nao", "na"].includes(String(valor))) continue;
    const { error } = await supabase.from("permit_checks").update({ answer: String(valor) }).eq("id", chave.slice(2));
    seErro(volta, error);
  }
  ok(volta);
}

/** Função do banco ainda não criada (SQL não rodado): a tela segue a regra antiga. */
const semFuncao = (e: { code?: string; message: string } | null) =>
  !!e && (e.code === "PGRST202" || /could not find the function/i.test(e.message));

/**
 * Libera a PT. Quem decide é o servidor (issue_permit, 0049): checklist completo sem "Não", todos assinados,
 * APR ligada finalizada, fim ainda não passado e permissão de quem libera, tudo com a hora do servidor.
 */
export async function liberarPt(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const id = String(formData.get("id"));
  const { supabase, user } = await usuario();
  const { error } = await supabase.rpc("issue_permit", { p_id: id });
  if (!semFuncao(error)) {
    seErro(volta, error);
    ok(volta);
  }
  // Regra antiga, só enquanto o SQL 0049 não foi rodado.
  const [{ data: checks }, { data: assinaturas }] = await Promise.all([
    supabase.from("permit_checks").select("answer").eq("permit_id", id),
    supabase.from("task_signatures").select("signed_at").eq("permit_id", id),
  ]);
  if ((checks ?? []).some((c) => !c.answer)) erro(volta, "Responda todo o checklist antes de liberar.");
  if ((checks ?? []).some((c) => c.answer === "nao"))
    erro(volta, "Há itens do checklist com “Não”. Corrija a condição antes de liberar.");
  if (!assinaturas?.length) erro(volta, "Inclua quem vai executar o serviço.");
  if (assinaturas!.some((a) => !a.signed_at)) erro(volta, "Todos os participantes precisam assinar antes da liberação.");
  const { data, error: e2 } = await supabase
    .from("work_permits")
    .update({ status: "liberada", issued_by: user.id, issued_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "solicitada")
    .select("id");
  seErro(volta, e2);
  if (!data?.length) erro(volta, "Só a equipe de segurança libera uma PT solicitada.");
  ok(volta);
}

/** Chama uma função do fluxo da PT (SQL 0058). */
async function fluxoPt(formData: FormData, funcao: string, args: Record<string, unknown> = {}) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const { supabase } = await usuario();
  const { error } = await supabase.rpc(funcao, { p_id: String(formData.get("id")), ...args });
  if (semFuncao(error)) erro(volta, "Esta ação precisa do SQL 0058 rodado no banco.");
  if (error) erro(volta, traduzErro(error.message));
  ok(volta);
}

/** Suspende a PT liberada (qualquer pessoa da equipe pode parar o serviço). O checklist volta sem respostas. */
export async function suspenderPt(formData: FormData) {
  await fluxoPt(formData, "suspender_pt", { p_motivo: campo(formData, "motivo") ?? "" });
}

/** Retoma a PT suspensa: o servidor confere de novo checklist, assinaturas, APR e medição de gás. */
export async function retomarPt(formData: FormData) {
  await fluxoPt(formData, "retomar_pt");
}

/** Encerra a PT com o checklist de encerramento e quem recebeu a área (encerrar_pt, 0058). */
export async function encerrarPt(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const id = String(formData.get("id"));
  const { supabase } = await usuario();
  const checks = Object.fromEntries(ENCERRAMENTO_PT.map(([k]) => [k, formData.get(`enc_${k}`) === "on"]));
  const { error } = await supabase.rpc("encerrar_pt", {
    p_id: id,
    p_checks: checks,
    p_recebido_por: campo(formData, "recebido") ?? "",
    p_notes: campo(formData, "notas"),
  });
  if (!semFuncao(error)) {
    if (error) erro(volta, traduzErro(error.message));
    ok(volta);
  }
  // Regra antiga (0049), só enquanto o SQL 0058 não foi rodado.
  const { error: e2 } = await supabase.rpc("close_permit", { p_id: id, p_cancel: false, p_notes: campo(formData, "notas") ?? "" });
  seErro(volta, e2);
  ok(volta);
}

/** Cancela a PT (solicitada, liberada ou suspensa), com motivo, pelo servidor (close_permit). */
export async function cancelarPt(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const motivo = campo(formData, "motivo") ?? "";
  if (motivo.length < 3) erro(volta, "Informe o motivo do cancelamento.");
  const { supabase } = await usuario();
  const { error } = await supabase.rpc("close_permit", { p_id: String(formData.get("id")), p_cancel: true, p_notes: motivo });
  if (error) erro(volta, traduzErro(error.message));
  ok(volta);
}

const numeroGas = (formData: FormData, nome: string) => {
  const t = campo(formData, nome);
  if (t === null) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

/** Registra uma medição de gás. Hora, quem mediu e se está dentro dos limites são gravados pelo banco. */
export async function registrarMedicao(formData: FormData) {
  const org = await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const valores = { o2: numeroGas(formData, "o2"), lel: numeroGas(formData, "lel"), h2s: numeroGas(formData, "h2s"), co: numeroGas(formData, "co") };
  if (valores.o2 === null || valores.lel === null) erro(volta, "Informe pelo menos O₂ e LIE.");
  if (Object.values(valores).some((v) => Number.isNaN(v))) erro(volta, "Use só números nas medições (ex.: 20,9).");
  if (valores.o2! > 100 || valores.lel! > 100) erro(volta, "O₂ e LIE são porcentagens (0 a 100).");
  const { supabase } = await usuario();
  const { error } = await supabase.from("permit_gas_readings").insert({
    organization_id: org.id,
    permit_id: String(formData.get("id")),
    instrument: campo(formData, "instrumento"),
    ...valores,
  });
  if (error && /permit_gas_readings/.test(error.message)) erro(volta, "A medição de gás precisa do SQL 0058 rodado no banco.");
  if (error) erro(volta, traduzErro(error.message));
  ok(volta);
}

/** Nova versão da PT: PT nova ligada à anterior, checklist sem respostas e equipe sem assinaturas (0046). */
export async function novaVersaoPt(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/app/pt");
  const id = String(formData.get("id"));
  const inicio = deLocal(campo(formData, "inicio"));
  const fim = deLocal(campo(formData, "fim"));
  const { supabase } = await usuario();
  const { data, error } = await supabase.rpc("new_permit_version", {
    p_id: id,
    p_reason: campo(formData, "motivo") ?? "",
    p_from: inicio,
    p_until: fim,
  });
  seErro(volta, error);
  const destino = volta.replace(id, String(data));
  revalidatePath(volta);
  redirect(destino);
}

/** Liga ou desliga a consulta pública (sem login) pelo QR da folha impressa. A regra de quem pode fica no banco. */
export async function consultaPublicaApr(formData: FormData) {
  await requireOrg();
  const base = formData.get("base") === "/meu" ? "/meu" : "/app";
  const id = String(formData.get("id"));
  const volta = voltaSegura(`${base}/apr/${id}/imprimir`, "/app/apr");
  const { supabase } = await usuario();
  const { error } = await supabase.rpc("set_apr_public", { p_id: id, p_enabled: formData.get("ligar") === "sim" });
  if (error) return redirect(`${volta}?erro=${encodeURIComponent(traduzErro(error.message))}`);
  revalidatePath(volta);
  redirect(volta);
}
