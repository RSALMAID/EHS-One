"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/recusas";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CAMPOS = [
  "location",
  "activity_description",
  "condition_reason",
  "activity_situation",
  "situation_evidence",
  "immediate_measure_reported",
  "executor_contractor_id",
  "executor_name",
  "identity_visibility",
  "sector_id",
  "front_id",
];

/**
 * Recusa enviada pelo celular (na hora ou depois, pela fila do aparelho). Não redireciona.
 * Fotos primeiro, num caminho fixo (reenviar não duplica); depois submit_refusal, que reconhece o reenvio pelo id.
 * revisao = o banco recusou o conteúdo; sem revisao = tentar de novo depois.
 */
export async function enviarRecusa(
  formData: FormData,
): Promise<{ ok: boolean; erro?: string; revisao?: boolean; numero?: number }> {
  const org = await requireOrg();
  let bruto: Record<string, unknown>;
  try {
    bruto = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { ok: false, revisao: true, erro: "Envio ilegível." };
  }
  const id = String(bruto.id ?? "");
  if (!UUID.test(id)) return { ok: false, revisao: true, erro: "Envio incompleto." };
  const p: Record<string, string> = { id, organization_id: org.id };
  for (const k of CAMPOS) if (typeof bruto[k] === "string") p[k] = bruto[k] as string;

  const supabase = await createClient();
  const fotos: { caminho: string; nome: string }[] = [];
  for (let i = 0; i < 6; i++) {
    const foto = formData.get(`f_${i}`);
    if (!(foto instanceof File) || foto.size === 0) continue;
    const ext = (foto.name.split(".").pop() ?? "jpg").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "jpg";
    const caminho = `${org.id}/recusas/${id}/foto-${i + 1}.${ext}`;
    const { error } = await supabase.storage.from("evidencias").upload(caminho, foto, { contentType: foto.type });
    if (error && !/exist|duplicate/i.test(error.message)) return { ok: false, erro: `A foto não subiu: ${error.message}` };
    fotos.push({ caminho, nome: foto.name });
  }

  const { data, error } = await supabase.rpc("submit_refusal", { p });
  if (error) return { ok: false, revisao: !!error.code, erro: error.message };
  for (const f of fotos) {
    const { error: e2 } = await supabase.from("risk_refusal_files").insert({
      organization_id: org.id,
      refusal_id: id,
      kind: "relato",
      file_path: f.caminho,
      file_name: f.nome,
    });
    if (e2 && e2.code !== "23505") return { ok: true, numero: (data as { number: number }).number, erro: `Recusa registrada, mas uma foto não foi ligada: ${e2.message}` };
  }
  revalidatePath("/meu/recusa");
  revalidatePath("/terceiro/recusa");
  revalidatePath(PATH, "layout");
  return { ok: true, numero: (data as { number: number }).number };
}

/** Receber, tratar, devolutiva, encerrar e reabrir: tudo pela função do banco (refusal_action). */
export async function acaoRecusa(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const acao = String(formData.get("acao"));
  const p: Record<string, string> = { de: String(formData.get("de")) };
  const campos: Record<string, string[]> = {
    tratar: ["handler_name", "assessment", "forwarding", "analysis_evidence", "event_number", "apr_number", "permit_number", "action_number"],
    devolutiva: ["feedback", "feedback_channel"],
    reabrir: ["reason"],
  };
  for (const k of campos[acao] ?? []) {
    const v = String(formData.get(k) ?? "").trim();
    p[k] = k.endsWith("_number") ? v.replace(/\D/g, "") : v;
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("refusal_action", { p_id: id, p_acao: acao, p });
  if (error) redirect(`${path}?erro=${encodeURIComponent(error.message)}`);
  revalidatePath(PATH, "layout");
  redirect(`${path}?salvo=1`);
}

/** Texto e telefone de emergência mostrados na tela de recusa. */
export async function salvarEmergencia(formData: FormData) {
  const org = await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_emergency_contact", {
    p_org: org.id,
    p_notice: campo(formData, "aviso") ?? "",
    p_phone: campo(formData, "telefone") ?? "",
  });
  if (error) redirect(`${PATH}?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/", "layout");
  redirect(`${PATH}?salvo=1`);
}
