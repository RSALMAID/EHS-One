"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { voltaSegura } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const TIPOS = ["tarefa", "epi", "treinamento"];

/** Grava a assinatura desenhada de um registro (APR/PT, entrega de EPI, presença em treinamento). */
export async function assinarRegistro(formData: FormData) {
  await requireOrg();
  const volta = voltaSegura(formData.get("voltar"), "/meu");
  const falha = (msg: string): never => redirect(`${volta}?erro=${encodeURIComponent(msg)}`);
  const tipo = String(formData.get("tipo"));
  const id = String(formData.get("id"));
  const imagem = String(formData.get("imagem") ?? "");
  if (!TIPOS.includes(tipo)) falha("Tipo de assinatura inválido.");
  if (formData.get("ciente") !== "on") falha("Marque a declaração antes de assinar.");
  if (!imagem.startsWith("data:image/png;base64,")) falha("Desenhe a assinatura no quadro.");

  const h = await headers();
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_record", {
    p_kind: tipo,
    p_target: id,
    p_image: imagem,
    p_ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"),
    p_device: h.get("user-agent"),
  });
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      falha("A assinatura desenhada precisa do script 0023_assinaturas.sql no Supabase.");
    }
    falha(error.message);
  }
  revalidatePath("/meu", "layout");
  revalidatePath("/app", "layout");
  redirect(volta);
}
