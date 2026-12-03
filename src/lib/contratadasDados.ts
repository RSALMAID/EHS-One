import type { Situacao } from "./contratadas";
import { createClient } from "./supabase/server";

/** Situação dos funcionários e documentos (com link temporário) de uma contratada. */
export async function dadosDaContratada(contratada: string) {
  const supabase = await createClient();
  const [{ data: sit, error }, { data: docs }] = await Promise.all([
    supabase.rpc("contractor_clearance", { p_contractor: contratada }),
    supabase
      .from("contractor_documents")
      .select("id, title, valid_until, file_name, file_path")
      .eq("contractor_id", contratada)
      .order("title"),
  ]);
  const caminhos = (docs ?? []).map((d) => d.file_path).filter((c): c is string => !!c);
  const { data: assinadas } = caminhos.length
    ? await supabase.storage.from("documentos").createSignedUrls(caminhos, 3600)
    : { data: [] };
  const url = (c: string | null) => (c ? (assinadas ?? []).find((a) => a.path === c)?.signedUrl ?? null : null);
  return {
    erro: error,
    situacao: (sit ?? []) as Situacao[],
    docs: (docs ?? []).map((d) => ({ ...d, url: url(d.file_path) })),
  };
}
