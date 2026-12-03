import { Handshake } from "lucide-react";
import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { dataBR, hoje } from "@/lib/datas";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { criarContratada } from "./actions";
import { CamposContratada } from "./CamposContratada";

type Props = { searchParams: Promise<{ erro?: string }> };

type Contratada = {
  id: string;
  name: string;
  service: string | null;
  contract_end: string | null;
  active: boolean;
  workers: { id: string; active: boolean }[];
};

export default async function ContratadasPage({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const { data, error: falha } = await supabase
    .from("contractors")
    .select("id, name, service, contract_end, active, workers(id, active)")
    .eq("organization_id", org.id)
    .order("active", { ascending: false })
    .order("name");
  const lista = (data ?? []) as unknown as Contratada[];
  const h = hoje();

  return (
    <div>
      <h1 className="titulo">Terceiros</h1>
      <p className="subtitulo">
        Cadastre as empresas contratadas, os funcionários delas e os documentos. Cada funcionário aparece liberado ou
        bloqueado, com o motivo: ASO, treinamentos do cargo, integração, contrato e documentos da contratada.
      </p>
      <Erro mensagem={erro} />
      <AvisoBanco erros={[falha]} script="0030_contratadas.sql" />

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((c) => {
          const ativos = c.workers.filter((w) => w.active).length;
          const vencido = c.contract_end && c.contract_end < h;
          return (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
              <div>
                <Link href={`/app/contratadas/${c.id}`} className="font-medium text-emerald-800 underline">{c.name}</Link>
                <p className="text-xs text-slate-500">
                  {c.service ?? "—"} · {ativos} funcionário(s) ativo(s)
                </p>
              </div>
              <span className={`text-xs ${!c.active || vencido ? "font-medium text-red-700" : "text-slate-500"}`}>
                {!c.active ? "inativa" : c.contract_end ? `${vencido ? "contrato venceu em" : "contrato até"} ${dataBR(c.contract_end)}` : ""}
              </span>
            </li>
          );
        })}
        {!lista.length && !falha && (
          <VazioLista icone={Handshake} titulo="Nenhuma contratada" texto="Cadastre as empresas terceiras que trabalham com você." />
        )}
      </ul>

      {!falha && (
        <form action={criarContratada} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-3">
          <p className="font-semibold sm:col-span-3">Nova contratada</p>
          <CamposContratada />
          <div className="sm:col-span-3">
            <button className="btn">Cadastrar e incluir funcionários</button>
          </div>
        </form>
      )}
    </div>
  );
}
