"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { campo, seErro } from "@/lib/form";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

const PATH = "/app/hht";

export async function salvarHht(formData: FormData) {
  const org = await requireOrg();
  const mes = campo(formData, "mes"); // AAAA-MM
  const pessoas = Number(formData.get("trabalhadores"));
  const horas = Number(String(formData.get("horas") ?? "").replace(/\./g, "").replace(",", "."));
  if (!mes || !/^\d{4}-\d{2}$/.test(mes) || !Number.isInteger(pessoas) || pessoas < 0 || !Number.isFinite(horas) || horas < 0) {
    redirect(`${PATH}?erro=${encodeURIComponent("Preencha o mês, o número de trabalhadores e as horas trabalhadas.")}`);
  }
  const unidade = campo(formData, "unidade");
  const supabase = await createClient();
  const dados = { workers_count: pessoas, hours_worked: horas, notes: campo(formData, "obs") };
  // Um lançamento por mês e unidade ("Empresa toda" = sem unidade). Lançar de novo substitui.
  let busca = supabase.from("hht_records").select("id").eq("organization_id", org.id).eq("month", `${mes}-01`);
  busca = unidade ? busca.eq("unit_id", unidade) : busca.is("unit_id", null);
  const { data: existente, error: erroBusca } = await busca.limit(1).maybeSingle();
  if (erroBusca?.code === "42703") {
    // Banco ainda sem a 0021 (sem unidade no HHT): um lançamento por mês.
    const { error } = await supabase
      .from("hht_records")
      .upsert({ organization_id: org.id, month: `${mes}-01`, ...dados }, { onConflict: "organization_id,month" });
    seErro(PATH, error);
  } else {
    seErro(PATH, erroBusca);
    const { error } = existente
      ? await supabase.from("hht_records").update(dados).eq("id", existente.id)
      : await supabase
          .from("hht_records")
          .insert({ organization_id: org.id, month: `${mes}-01`, ...(unidade ? { unit_id: unidade } : {}), ...dados });
    seErro(PATH, error);
  }
  revalidatePath(PATH);
  revalidatePath("/painel");
}

export async function removerHht(formData: FormData) {
  await requireOrg();
  const supabase = await createClient();
  const { error } = await supabase.from("hht_records").delete().eq("id", String(formData.get("id")));
  seErro(PATH, error);
  revalidatePath(PATH);
  revalidatePath("/painel");
}
