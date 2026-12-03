"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ConteudoEpi } from "@/lib/biblioteca";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/epi";

function inteiro(formData: FormData, nome: string): number | null {
  const n = Number(formData.get(nome));
  return Number.isInteger(n) && n > 0 ? n : null;
}

function dadosItem(formData: FormData) {
  return {
    name: campo(formData, "nome"),
    ca_number: campo(formData, "ca"),
    ca_valid_until: campo(formData, "validade"),
    manufacturer: campo(formData, "fabricante"),
    replacement_days: inteiro(formData, "troca"),
  };
}

export async function adicionarItem(formData: FormData) {
  const org = await requireOrg();
  const dados = dadosItem(formData);
  if (!dados.name) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("ppe_items")
    .insert({ ...dados, organization_id: org.id, stock: inteiro(formData, "estoque") ?? 0 });
  seErro(PATH, error);
  revalidatePath(PATH);
}

export async function salvarItem(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const dados = dadosItem(formData);
  if (!dados.name) return;
  const supabase = await createClient();
  const { error } = await supabase
    .from("ppe_items")
    .update({ ...dados, active: formData.get("ativo") === "on" })
    .eq("id", id);
  seErro(path, error);
  revalidatePath(path);
}

/** Entrada (compra) ou acerto de estoque. Quantidade negativa tira do estoque. */
export async function movimentarEstoque(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const qtd = Number(formData.get("quantidade"));
  if (!Number.isInteger(qtd) || qtd === 0) return;
  const supabase = await createClient();
  const { data: item } = await supabase.from("ppe_items").select("stock").eq("id", id).single();
  if (!item) return;
  const novo = item.stock + qtd;
  if (novo < 0) redirect(`${path}?erro=${encodeURIComponent(`O estoque ficaria negativo (há ${item.stock}).`)}`);
  const { error } = await supabase.from("ppe_items").update({ stock: novo }).eq("id", id);
  seErro(path, error);
  revalidatePath(path);
}

export async function salvarCargosObrigatorios(formData: FormData) {
  const org = await requireOrg();
  const id = String(formData.get("id"));
  const path = `${PATH}/${id}`;
  const cargos = formData.getAll("cargos").map(String);
  const supabase = await createClient();
  const { error: e1 } = await supabase.from("ppe_job_roles").delete().eq("ppe_item_id", id);
  seErro(path, e1);
  if (cargos.length) {
    const { error } = await supabase
      .from("ppe_job_roles")
      .insert(cargos.map((c) => ({ ppe_item_id: id, job_role_id: c, organization_id: org.id })));
    seErro(path, error);
  }
  revalidatePath(path);
}

export async function removerItem(formData: FormData) {
  await requireOrg();
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("ppe_items").delete().eq("id", id);
  if (error?.code === "23503") {
    redirect(
      `${PATH}/${id}?erro=${encodeURIComponent("Este EPI já tem entregas registradas e não pode ser excluído. Desmarque “Em uso” para tirá-lo da lista.")}`,
    );
  }
  seErro(`${PATH}/${id}`, error);
  revalidatePath(PATH);
  redirect(PATH);
}

export async function registrarEntrega(formData: FormData) {
  const org = await requireOrg();
  const path = `${PATH}/entregas`;
  const trabalhador = campo(formData, "trabalhador");
  const item = campo(formData, "item");
  const pelo_app = formData.get("modo") === "app";
  const desenho = formData.get("desenho") === "1";
  const imagem = String(formData.get("imagem") ?? "");
  if (!trabalhador || !item) {
    redirect(`${path}?erro=${encodeURIComponent("Escolha o trabalhador e o EPI.")}`);
  }
  if (!pelo_app && desenho && !imagem.startsWith("data:image/png;base64,")) {
    redirect(`${path}?erro=${encodeURIComponent("Peça para o trabalhador assinar no quadro.")}`);
  }
  const supabase = await createClient();
  // Com o quadro de assinatura, o nome vem da ficha; sem ele, o trabalhador digita.
  let assinatura = campo(formData, "assinatura");
  if (!pelo_app && desenho && !assinatura) {
    const { data: w } = await supabase.from("workers").select("full_name").eq("id", trabalhador).maybeSingle();
    assinatura = w?.full_name ?? null;
  }
  if (!pelo_app && (!assinatura || formData.get("declaro") !== "on")) {
    redirect(
      `${path}?erro=${encodeURIComponent("Peça para o trabalhador assinar e marcar a declaração, ou escolha a confirmação pelo celular.")}`,
    );
  }
  if (pelo_app) {
    const { data: w } = await supabase.from("workers").select("user_id").eq("id", trabalhador).maybeSingle();
    if (!w?.user_id) {
      redirect(
        `${path}?erro=${encodeURIComponent("Este trabalhador ainda não tem acesso ao Meu EHS. Convide-o em Trabalhadores ou use a assinatura por nome.")}`,
      );
    }
  }
  const { data: nova, error } = await supabase.from("ppe_deliveries").insert({
    organization_id: org.id,
    worker_id: trabalhador,
    ppe_item_id: item,
    quantity: inteiro(formData, "quantidade") ?? 1,
    delivered_on: campo(formData, "data") ?? undefined,
    reason: String(formData.get("motivo") ?? "primeira"),
    signature_name: pelo_app ? null : assinatura,
  }).select("id").single();
  seErro(path, error);
  if (!pelo_app && imagem.startsWith("data:image/png;base64,")) {
    const h = await headers();
    const { error: e2 } = await supabase.rpc("sign_record", {
      p_kind: "epi",
      p_target: nova!.id,
      p_image: imagem,
      p_ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"),
      p_device: h.get("user-agent"),
    });
    if (e2) redirect(`${path}?erro=${encodeURIComponent(`Entrega registrada, mas a assinatura não foi gravada: ${e2.message}`)}`);
  }
  revalidatePath(PATH, "layout");
  redirect(`${path}?ok=1`);
}

export async function excluirEntrega(formData: FormData) {
  await requireOrg();
  const path = `${PATH}/entregas`;
  const supabase = await createClient();
  const { error } = await supabase.from("ppe_deliveries").delete().eq("id", String(formData.get("id")));
  seErro(path, error);
  revalidatePath(PATH, "layout");
}

/** Abre uma ação na Central de Ações a partir de uma pendência de EPI. */
export async function criarAcaoEpi(formData: FormData) {
  const org = await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("actions").insert({
    organization_id: org.id,
    origin: "vencimento",
    origin_ref: campo(formData, "item"),
    problem: String(formData.get("problema")),
    action: String(formData.get("acao")),
    due_date: campo(formData, "prazo"),
  });
  seErro(`${PATH}/pendencias`, error);
  revalidatePath("/app/acoes");
  redirect("/app/acoes");
}

/** Copia EPIs da Biblioteca EHS One para o cadastro da empresa (sem CA: cada empresa informa o seu). */
export async function adicionarEpisDaBiblioteca(formData: FormData) {
  const org = await requireOrg();
  const codigos = formData.getAll("modelo").map(String);
  if (!codigos.length) return;
  const supabase = await createClient();
  const [{ data: modelos }, { data: atuais }] = await Promise.all([
    supabase.from("model_library").select("content").eq("kind", "epi").in("code", codigos),
    supabase.from("ppe_items").select("name").eq("organization_id", org.id),
  ]);
  const existentes = new Set((atuais ?? []).map((i) => i.name.trim().toLowerCase()));
  const novos = (modelos ?? [])
    .map((m) => m.content as ConteudoEpi)
    .filter((c) => !existentes.has(c.nome.trim().toLowerCase()))
    .map((c) => ({ organization_id: org.id, name: c.nome, replacement_days: c.troca_dias, stock: 0 }));
  if (novos.length) {
    const { error } = await supabase.from("ppe_items").insert(novos);
    seErro(PATH, error);
  }
  revalidatePath(PATH);
}
