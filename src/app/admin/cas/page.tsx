import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { createClient } from "@/lib/supabase/server";
import { ImportarCas } from "./ImportarCas";

/** Catálogo de CAs (base pública do CAEPI), usado por todas as empresas para cadastrar EPI. */
export default async function CasPage() {
  const supabase = await createClient();
  const [{ count, error }, { count: validos }, { data: ultimo }] = await Promise.all([
    supabase.from("ca_catalog").select("ca", { count: "exact", head: true }),
    supabase.from("ca_catalog").select("ca", { count: "exact", head: true }).eq("status", "VÁLIDO"),
    supabase.from("ca_catalog").select("updated_at").order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return (
    <div>
      <Link href="/admin" className="text-sm text-emerald-700 underline">← Empresas e planos</Link>
      <h1 className="titulo mt-3">Catálogo de CAs</h1>
      <p className="subtitulo">
        Base pública de Certificados de Aprovação (CAEPI). As empresas buscam aqui e adicionam o EPI ao próprio cadastro.
        Para atualizar, baixe o relatório novo no mesmo formato e carregue de novo: CA que já existe é atualizado, CA novo é
        incluído, e a validade do CA nos EPIs das empresas acompanha.
      </p>
      <AvisoBanco erros={[error]} script="0056_v1_epi.sql" />
      {!error && (
        <p className="mt-4 text-sm text-slate-700">
          {(count ?? 0).toLocaleString("pt-BR")} CAs no catálogo ({(validos ?? 0).toLocaleString("pt-BR")} válidos)
          {ultimo?.updated_at && ` · última carga em ${new Date(ultimo.updated_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`}
        </p>
      )}
      <div className="mt-4">
        <ImportarCas />
      </div>
    </div>
  );
}
