import { FileBadge } from "lucide-react";
import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { dataBR } from "@/lib/datas";
import { COR_BADGE, situacaoLicenca, situacaoPrazo, TIPOS_LICENCA } from "@/lib/licencas";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { criarLicenca } from "./actions";
import { CamposLicenca } from "./CamposLicenca";

type Props = { searchParams: Promise<{ erro?: string }> };

type Licenca = {
  id: string;
  kind: string;
  number: string | null;
  agency: string | null;
  activity: string | null;
  valid_until: string | null;
  renewal_days: number;
  renewal_requested_on: string | null;
  units: { name: string } | null;
  license_conditions: { next_due_on: string | null; done: boolean }[];
};

export default async function LicencasPage({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data, error: falha }, { data: unidades }] = await Promise.all([
    supabase
      .from("env_licenses")
      .select("id, kind, number, agency, activity, valid_until, renewal_days, renewal_requested_on, units(name), license_conditions(next_due_on, done)")
      .eq("organization_id", org.id)
      .order("valid_until", { ascending: true, nullsFirst: false }),
    supabase.from("units").select("id, name").eq("organization_id", org.id).order("name"),
  ]);
  const lista = (data ?? []) as unknown as Licenca[];

  return (
    <div>
      <Link href="/app/ambiente" className="text-sm text-emerald-700 underline">← Meio ambiente</Link>
      <h1 className="titulo mt-3">Licenças e condicionantes</h1>
      <p className="subtitulo">
        Cadastre cada licença com a validade e a antecedência para pedir a renovação (a LO pede, em geral, 120 dias antes do
        vencimento). Nas condicionantes, registre cada cumprimento: o próximo prazo é calculado sozinho.
      </p>
      <Erro mensagem={erro} />
      <AvisoBanco erros={[falha]} script="0026_licencas.sql" />

      <ul className="mt-4 space-y-2">
        {lista.map((l) => {
          const s = situacaoLicenca(l.valid_until, l.renewal_days, l.renewal_requested_on);
          const atrasadas = l.license_conditions.filter((c) => situacaoPrazo(c.next_due_on, c.done).rotulo === "atrasada").length;
          return (
            <li key={l.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link href={`/app/ambiente/licencas/${l.id}`} className="font-medium text-emerald-800 underline">
                    {TIPOS_LICENCA[l.kind] ?? l.kind}
                    {l.number ? ` nº ${l.number}` : ""}
                  </Link>
                  <p className="text-slate-600">
                    {[l.agency, l.units?.name, l.activity].filter(Boolean).join(" · ") || "—"}
                  </p>
                </div>
                <div className="text-right">
                  <span className={`rounded-full border px-2 py-0.5 text-xs ${COR_BADGE[s.cor]}`}>{s.rotulo}</span>
                  <p className="mt-1 text-xs text-slate-500">
                    {l.valid_until ? `vence ${dataBR(l.valid_until)}` : ""}
                    {s.renovarAte && !l.renewal_requested_on ? ` · pedir renovação até ${dataBR(s.renovarAte)}` : ""}
                  </p>
                </div>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {l.license_conditions.length} condicionante(s)
                {atrasadas > 0 && <span className="font-medium text-red-700"> · {atrasadas} atrasada(s)</span>}
              </p>
            </li>
          );
        })}
        {!lista.length && !falha && (
          <VazioLista
            icone={FileBadge}
            titulo="Nenhuma licença cadastrada"
            texto="Cadastre a licença de operação, outorgas, AVCB e alvarás para controlar vencimentos e condicionantes."
          />
        )}
      </ul>

      {!falha && (
        <form id="novo" action={criarLicenca} className="mt-6 grid scroll-mt-20 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-3">
          <p className="font-semibold sm:col-span-3">Nova licença</p>
          <CamposLicenca unidades={unidades ?? []} />
          <div className="sm:col-span-3">
            <button className="btn">Cadastrar e incluir as condicionantes</button>
          </div>
        </form>
      )}
    </div>
  );
}
