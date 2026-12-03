"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { textoTermo, VERSAO_TERMO } from "@/lib/lgpd";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/meu/privacidade";

export async function aceitarTermo(formData: FormData) {
  const org = await requireOrg();
  if (!org.workerId) redirect("/meu");
  if (formData.get("ciente") !== "on") redirect(`${PATH}?erro=${encodeURIComponent("Marque que leu o termo.")}`);
  const h = await headers();
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_privacy_term", {
    p_worker: org.workerId,
    p_version: VERSAO_TERMO,
    p_text: textoTermo(org.name),
    p_ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip"),
    p_device: h.get("user-agent"),
  });
  if (error) redirect(`${PATH}?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/meu", "layout");
  redirect(PATH);
}

export async function revogarTermo() {
  const org = await requireOrg();
  if (!org.workerId) redirect("/meu");
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_privacy_term", { p_worker: org.workerId });
  if (error) redirect(`${PATH}?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/meu", "layout");
  redirect(PATH);
}
