import { Armchair } from "lucide-react";
import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { dataBR, hoje } from "@/lib/datas";
import { corNivel, numeroErgo, rotuloNivel, rotuloPrioridade, STATUS_AVAL } from "@/lib/ergonomia";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { AbasErgo } from "./Abas";
import { criarAep } from "./actions";

type Props = { searchParams: Promise<{ erro?: string; status?: string }> };

type Aep = {
  id: string;
  number: number;
  status: string;
  version: number;
  assessed_on: string;
  evaluators: string | null;
  level: number | null;
  priority: number | null;
  aet_decision: string | null;
  ergo_workstations: { name: string } | null;
  sectors: { name: string } | null;
};

const FILTROS: [string, string][] = [
  ["todas", "Todas"],
  ["rascunho", "Rascunho"],
  ["revisao", "Em revisão"],
  ["aprovada", "Aprovadas"],
];

export default async function ErgonomiaPage({ searchParams }: Props) {
  const { erro, status = "todas" } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [aeps, postos] = await Promise.all([
    supabase
      .from("ergo_assessments")
      .select("id, number, status, version, assessed_on, evaluators, level, priority, aet_decision, ergo_workstations(name), sectors(name)")
      .eq("organization_id", org.id)
      .eq("kind", "aep")
      .order("assessed_on", { ascending: false })
      .order("number", { ascending: false }),
    supabase.from("ergo_workstations").select("id, name").eq("organization_id", org.id).eq("active", true).order("name"),
  ]);
  const todas = (aeps.data ?? []) as unknown as Aep[];
  const lista = status === "todas" ? todas : todas.filter((a) => a.status === status);
  const criticas = todas.filter((a) => a.status !== "aprovada" && (a.level ?? -1) >= 2).length;

  return (
    <div>
      <h1 className="titulo">Ergonomia</h1>
      <p className="mt-1 text-sm text-slate-600">
        Avaliação Ergonômica Preliminar (AEP) da NR-17: observe a atividade real, classifique os fatores de biomecânica,
        organização, cognição, ambiente e mobiliário, ouça os trabalhadores e decida se precisa de AET. A classificação
        nunca esconde uma condição grave isolada, e as ações vão para o Plano de ação.
      </p>
      <AbasErgo ativa="aep" />
      <Erro mensagem={erro} />
      <AvisoBanco erros={[aeps.error, postos.error]} script="0034_ergonomia.sql" />

      {criticas > 0 && (
        <p className="mt-4 rounded-md border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
          {criticas} AEP em andamento com classificação Alta ou Crítica.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {FILTROS.map(([k, t]) => (
          <Link
            key={k}
            href={k === "todas" ? "/app/ergonomia" : `/app/ergonomia?status=${k}`}
            className={`rounded-full border px-3 py-1 ${
              status === k ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300 hover:border-emerald-700"
            }`}
          >
            {t} <span className="text-slate-500">{k === "todas" ? todas.length : todas.filter((a) => a.status === k).length}</span>
          </Link>
        ))}
      </div>

      <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <div>
              <Link href={`/app/ergonomia/aep/${a.id}`} className="font-medium text-emerald-800 underline">
                {numeroErgo("aep", a.number)}
              </Link>
              <span className="text-slate-700"> · {a.ergo_workstations?.name ?? "posto não vinculado"}</span>
              <div className="text-xs text-slate-500">
                {dataBR(a.assessed_on)}
                {a.sectors ? ` · ${a.sectors.name}` : ""}
                {a.evaluators ? ` · ${a.evaluators}` : ""} · v{a.version} · {STATUS_AVAL[a.status] ?? a.status}
                {a.aet_decision ? ` · ${a.aet_decision}` : ""}
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className={`rounded px-2 py-0.5 ${corNivel(a.level)}`}>{rotuloNivel(a.level)}</span>
              {(a.priority ?? -1) >= 0 && <span className="text-slate-600">{rotuloPrioridade(a.priority)}</span>}
            </div>
          </li>
        ))}
        {!lista.length && (
          <VazioLista
            icone={Armchair}
            titulo={todas.length ? "Nenhuma AEP neste filtro" : "Nenhuma AEP ainda"}
            texto="Cadastre os postos de trabalho e comece a primeira Avaliação Ergonômica Preliminar."
          />
        )}
      </ul>

      <details id="novo" className="mt-6" open={!todas.length}>
        <summary className="cursor-pointer text-sm font-medium text-emerald-800">+ Nova AEP</summary>
        <form action={criarAep} className="mt-2 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-2">
          <label>
            Posto de trabalho
            <select name="posto" className="input mt-1" defaultValue="">
              <option value="">(escolher depois)</option>
              {(postos.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-slate-500">
              Não achou? <Link href="/app/ergonomia/postos" className="underline">Cadastre o posto</Link>.
            </span>
          </label>
          <label>
            Data da avaliação
            <input name="data" type="date" defaultValue={hoje()} className="input mt-1" />
          </label>
          <div className="sm:col-span-2">
            <button className="btn">Criar AEP</button>
          </div>
        </form>
      </details>
    </div>
  );
}
