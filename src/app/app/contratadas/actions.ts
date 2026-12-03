"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { caminhoDocContratada } from "@/lib/contratadas";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/contratadas";

/** Volta para a Gestão da contratada ou para o portal do terceiro (nada além disso). */
function volta(formData: FormData, contratada: string) {
  const v = String(formData.get("voltar") ?? "");
  return v === "/terceiro" ? v : `${PATH}/${contratada}`;
}

function dadosContratada(formData: FormData) {
  return {
    name: campo(formData, "nome") ?? "Contratada",
    cnpj: campo(formData, "cnpj"),
    service: campo(formData, "servico"),
    contact_name: campo(formData, "contato"),
    contact_email: campo(formData, "email"),
    contact_phone: campo(formData, "telefone"),
    contract_start: campo(formData, "inicio"),
    contract_end: campo(formData, "fim"),
    notes: campo(formData, "obs"),
  };
}

export async function criarContratada(formData: FormData) {
  const org = await requireOrg();
  if (!campo(formData, "nome")) redirect(`${PATH}?erro=${encodeURIComponent("Informe o nome da contratada.")}`);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("contractors")
    .insert({ ...dadosContratada(formData), organization_id: org.id })
    .select("id")
    .single();
  seErro(PATH, error);
  revalidatePath(PATH);
  redirect(`${PATH}/${data!.id}`);
}

export async function salvarContratada(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("contractors")
    .update({ ...dadosContratada(formData), active: formData.get("ativa") === "on" })
    .eq("id", id);
  seErro(`${PATH}/${id}`, error);
  revalidatePath(PATH, "layout");
  redirect(`${PATH}/${id}`);
}

/** Cadastra um funcionário da contratada (pela Gestão ou pelo portal do terceiro). */
export async function adicionarFuncionario(formData: FormData) {
  const org = await requireOrg();
  const contratada = String(formData.get("contratada"));
  const path = volta(formData, contratada);
  const nome = campo(formData, "nome");
  if (!nome) redirect(`${path}?erro=${encodeURIComponent("Informe o nome do funcionário.")}`);
  const supabase = await createClient();
  const { error } = await supabase.from("workers").insert({
    organization_id: org.id,
    full_name: nome,
    cpf: campo(formData, "cpf"),
    job_role_id: campo(formData, "cargo"),
    is_contractor: true,
    contractor_id: contratada,
  });
  seErro(path, error);
  revalidatePath(path);
}

/** Liga à contratada um trabalhador que já estava cadastrado como terceiro. */
export async function vincularFuncionario(formData: FormData) {
  await requireOrg();
  const contratada = String(formData.get("contratada"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("workers")
    .update({ contractor_id: contratada, is_contractor: true })
    .eq("id", String(formData.get("trabalhador")));
  seErro(`${PATH}/${contratada}`, error);
  revalidatePath(`${PATH}/${contratada}`);
}

/** Registra a integração de segurança (só a equipe da empresa). */
export async function registrarIntegracao(formData: FormData) {
  await requireOrg();
  const contratada = String(formData.get("contratada"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("workers")
    .update({ integration_on: campo(formData, "data") })
    .eq("id", String(formData.get("trabalhador")));
  seErro(`${PATH}/${contratada}`, error);
  revalidatePath(`${PATH}/${contratada}`);
}

/** Desliga ou religa o funcionário (sai da obra, volta). */
export async function ativarFuncionario(formData: FormData) {
  await requireOrg();
  const contratada = String(formData.get("contratada"));
  const path = volta(formData, contratada);
  const supabase = await createClient();
  const { error } = await supabase
    .from("workers")
    .update({ active: formData.get("ativo") === "1" })
    .eq("id", String(formData.get("trabalhador")));
  seErro(path, error);
  revalidatePath(path);
}

export async function enviarDocumento(formData: FormData) {
  const org = await requireOrg();
  const contratada = String(formData.get("contratada"));
  const path = volta(formData, contratada);
  const titulo = campo(formData, "titulo");
  if (!titulo) redirect(`${path}?erro=${encodeURIComponent("Informe qual é o documento.")}`);
  const supabase = await createClient();
  const arquivo = formData.get("arquivo");
  let file_path: string | null = null;
  let file_name: string | null = null;
  if (arquivo instanceof File && arquivo.size > 0) {
    file_path = caminhoDocContratada(org.id, contratada, arquivo.name);
    file_name = arquivo.name;
    const { error } = await supabase.storage.from("documentos").upload(file_path, arquivo, { contentType: arquivo.type });
    seErro(path, error);
  }
  const { error } = await supabase.from("contractor_documents").insert({
    organization_id: org.id,
    contractor_id: contratada,
    title: titulo,
    valid_until: campo(formData, "validade"),
    file_path,
    file_name,
  });
  seErro(path, error);
  revalidatePath(path);
}

export async function excluirDocumento(formData: FormData) {
  await requireOrg();
  const contratada = String(formData.get("contratada"));
  const path = volta(formData, contratada);
  const supabase = await createClient();
  const id = String(formData.get("id"));
  const { data: doc } = await supabase.from("contractor_documents").select("file_path").eq("id", id).maybeSingle();
  const { error } = await supabase.from("contractor_documents").delete().eq("id", id);
  seErro(path, error);
  if (doc?.file_path) await supabase.storage.from("documentos").remove([doc.file_path]);
  revalidatePath(path);
}

/** Convida o responsável da contratada para o portal (perfil "contratada"). */
export async function convidarResponsavel(formData: FormData) {
  const org = await requireOrg();
  const contratada = String(formData.get("contratada"));
  const path = `${PATH}/${contratada}`;
  const email = campo(formData, "email")?.toLowerCase();
  if (!email || !email.includes("@")) redirect(`${path}?erro=${encodeURIComponent("Informe um e-mail válido.")}`);
  const supabase = await createClient();
  const { error } = await supabase
    .from("invitations")
    .insert({ organization_id: org.id, email, role: "contratada", contractor_id: contratada });
  if (error?.code === "23505") redirect(`${path}?erro=${encodeURIComponent("Já existe um convite pendente para este e-mail.")}`);
  seErro(path, error);
  revalidatePath(path);
  redirect(`${path}?ok=convite`);
}

export async function cancelarConviteResponsavel(formData: FormData) {
  await requireOrg();
  const contratada = String(formData.get("contratada"));
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").delete().eq("id", String(formData.get("id")));
  seErro(`${PATH}/${contratada}`, error);
  revalidatePath(`${PATH}/${contratada}`);
}
