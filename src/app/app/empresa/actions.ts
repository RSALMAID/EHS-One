"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { LOGO_MAX_BYTES, LOGO_TIPOS } from "@/lib/logo";
import { perfisConvidaveis, requireOrg, type Role } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/empresa";

export async function salvarEmpresa(formData: FormData) {
  const org = await requireOrg();
  const supabase = await createClient();
  const n = Number(formData.get("funcionarios"));
  const { error } = await supabase
    .from("organizations")
    .update({
      name: campo(formData, "nome") ?? org.name,
      cnpj: campo(formData, "cnpj"),
      segment: campo(formData, "segmento"),
      employee_count: Number.isFinite(n) && n > 0 ? n : null,
    })
    .eq("id", org.id);
  seErro(PATH, error);
  if (formData.has("grau")) {
    const g = Number(formData.get("grau"));
    const { error: e2 } = await supabase
      .from("organizations")
      .update({ cnae: campo(formData, "cnae"), risk_grade: g >= 1 && g <= 4 ? g : null })
      .eq("id", org.id);
    seErro(PATH, e2);
  }
  revalidatePath("/app", "layout");
}

export async function adicionarUnidade(formData: FormData) {
  const org = await requireOrg();
  const nome = campo(formData, "nome");
  if (!nome) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("units")
    .insert({ organization_id: org.id, name: nome, address: campo(formData, "endereco") });
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function removerUnidade(formData: FormData) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("units").delete().eq("id", String(formData.get("id")));
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function convidarEquipe(formData: FormData) {
  const org = await requireOrg();
  const email = (campo(formData, "email") ?? "").toLowerCase();
  const perfil = campo(formData, "perfil") ?? "";
  if (!email.includes("@") || !perfisConvidaveis(org.role).includes(perfil as Role)) {
    redirect(`${PATH}?erro=${encodeURIComponent("Informe um e-mail válido e um perfil que você pode convidar.")}#equipe`);
  }
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").insert({ organization_id: org.id, email, role: perfil });
  if (error?.code === "23505") {
    redirect(`${PATH}?erro=${encodeURIComponent("Já existe um convite pendente para este e-mail.")}#equipe`);
  }
  if (error?.code === "22P02") {
    redirect(
      `${PATH}?erro=${encodeURIComponent("Este perfil precisa do script 0021_painel_executivo.sql no Supabase.")}#equipe`,
    );
  }
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function cancelarConviteEquipe(formData: FormData) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("invitations").delete().eq("id", String(formData.get("id")));
  seErro(PATH, error);
  revalidatePath(PATH);
}

const erroLogo = (m: string) => redirect(`${PATH}?erro=${encodeURIComponent(m)}#logo`);

export async function enviarLogo(formData: FormData) {
  const org = await requireOrg();
  const f = formData.get("logo");
  if (!(f instanceof File) || f.size === 0) erroLogo("Escolha um arquivo de imagem.");
  const arq = f as File;
  if (!LOGO_TIPOS.includes(arq.type)) erroLogo("Use uma imagem PNG, JPG ou WebP.");
  if (arq.size > LOGO_MAX_BYTES) erroLogo("A logo pode ter no máximo 1 MB.");
  const supabase = await createClient();
  const ext = arq.type === "image/png" ? "png" : arq.type === "image/webp" ? "webp" : "jpg";
  const caminho = `${org.id}/logo-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("logos").upload(caminho, arq, { contentType: arq.type });
  seErro(PATH, error);
  const { data: antes } = await supabase.from("organizations").select("logo_path").eq("id", org.id).single();
  const { error: e2 } = await supabase.rpc("set_org_logo", { p_org: org.id, p_path: caminho });
  seErro(PATH, e2);
  if (antes?.logo_path) await supabase.storage.from("logos").remove([antes.logo_path]);
  revalidatePath("/app", "layout");
}

export async function removerLogo() {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data: antes } = await supabase.from("organizations").select("logo_path").eq("id", org.id).single();
  const { error } = await supabase.rpc("set_org_logo", { p_org: org.id, p_path: null });
  seErro(PATH, error);
  if (antes?.logo_path) await supabase.storage.from("logos").remove([antes.logo_path]);
  revalidatePath("/app", "layout");
}
