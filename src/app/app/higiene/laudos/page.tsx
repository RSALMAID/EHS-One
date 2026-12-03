import { FileText } from "lucide-react";
import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { dataBR, hoje } from "@/lib/datas";
import { TIPOS_LAUDO } from "@/lib/laudos";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { criarLaudo } from "./actions";
import { CamposLaudo } from "./CamposLaudo";

type Props = { searchParams: Promise<{ erro?: string }> };

type Laudo = {
  id: string;
  kind: string;
  title: string;
  issued_on: string | null;
  valid_until: string | null;
  responsible_name: string | null;
  report_findings: { id: string }[];
};

export default async function LaudosPage({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data, error: falha }, { data: documentos }] = await Promise.all([
    supabase
      .from("technical_reports")
      .select("id, kind, title, issued_on, valid_until, responsible_name, report_findings(id)")
      .eq("organization_id", org.id)
      .order("issued_on", { ascending: false, nullsFirst: false }),
    supabase.from("documents").select("id, title").eq("organization_id", org.id).order("title"),
  ]);
  const lista = (data ?? []) as unknown as Laudo[];
  const h = hoje();

  return (
    <div>
      <Link href="/app/higiene" className="text-sm text-emerald-700 underline">← Higiene ocupacional</Link>
      <h1 className="titulo mt-3">Laudos</h1>
      <p className="subtitulo">
        LTCAT, insalubridade e periculosidade com o responsável técnico e a conclusão de cada GHE. Essas conclusões
        entram no PPP de cada trabalhador.
      </p>
      <Erro mensagem={erro} />
      <AvisoBanco erros={[falha]} script="0027_laudos_ppp.sql" />

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((l) => (
          <li key={l.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
            <div>
              <Link href={`/app/higiene/laudos/${l.id}`} className="font-medium text-emerald-800 underline">{l.title}</Link>
              <p className="text-xs text-slate-500">
                {TIPOS_LAUDO[l.kind] ?? l.kind}
                {l.issued_on ? ` · emitido ${dataBR(l.issued_on)}` : ""}
                {l.responsible_name ? ` · ${l.responsible_name}` : ""}
                {` · ${l.report_findings.length} GHE(s)`}
              </p>
            </div>
            {l.valid_until && (
              <span className={`text-xs ${l.valid_until < h ? "font-medium text-red-700" : "text-slate-500"}`}>
                {l.valid_until < h ? "revisão vencida" : "revisar até"} {dataBR(l.valid_until)}
              </span>
            )}
          </li>
        ))}
        {!lista.length && !falha && (
          <VazioLista icone={FileText} titulo="Nenhum laudo cadastrado" texto="Cadastre o LTCAT e os laudos de insalubridade e periculosidade." />
        )}
      </ul>

      {!falha && (
        <form action={criarLaudo} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-3">
          <p className="font-semibold sm:col-span-3">Novo laudo</p>
          <CamposLaudo documentos={documentos ?? []} />
          <div className="sm:col-span-3">
            <button className="btn">Cadastrar e incluir as conclusões por GHE</button>
          </div>
        </form>
      )}
    </div>
  );
}
