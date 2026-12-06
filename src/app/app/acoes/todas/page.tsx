import Link from "next/link";
import { AcaoCard } from "@/components/AcaoCard";
import { Erro } from "@/components/Erro";
import { consultarAcoes, FILTROS_ACAO, lerFiltrosAcao } from "@/lib/acaoConsulta";
import { historicoPrazos } from "@/lib/acaoFluxo";
import { ORIGENS } from "@/lib/acoes";
import { evidenciasDe } from "@/lib/evidencias";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function TodasAcoesPage({ searchParams }: Props) {
  const sp = await searchParams;
  const f = lerFiltrosAcao(sp);
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ linhas: acoes }, { data: pessoas }] = await Promise.all([
    consultarAcoes(supabase, org.id, f),
    supabase.from("workers").select("id, full_name").eq("organization_id", org.id).eq("active", true).order("full_name"),
  ]);
  const ids = acoes.map((a) => a.id);
  const [evidencias, prazos] = await Promise.all([evidenciasDe(ids), historicoPrazos(supabase, ids)]);
  const query = (extra: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ status: f.status, origem: f.origem, responsavel: f.responsavel, de: f.de, ate: f.ate, ...extra }))
      if (v) p.set(k, v);
    return p.toString();
  };
  const voltar = `/app/acoes/todas?status=${f.status}`;
  const podeReabrir = ["proprietario", "admin_ehs"].includes(org.role);

  return (
    <div>
      <Link href="/app/acoes" className="text-sm text-emerald-700 underline">← Planos de ação</Link>
      <h1 className="mt-3 text-2xl font-bold">Todas as ações</h1>
      <p className="mt-1 text-sm text-slate-600">
        O responsável envia com evidência e a gestão valida (o responsável não valida a própria ação). Prazo só muda com motivo.
      </p>
      <Erro mensagem={sp.erro} />
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {Object.entries(FILTROS_ACAO).map(([v, l]) => (
          <Link
            key={v}
            href={`/app/acoes/todas?${query({ status: v })}`}
            className={`rounded-full border px-3 py-1 ${v === f.status ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300"}`}
          >
            {l}
          </Link>
        ))}
      </div>
      <form className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-6">
        <input type="hidden" name="status" value={f.status} />
        <label>
          Origem
          <select name="origem" defaultValue={f.origem ?? ""} className="input mt-1">
            <option value="">Todas</option>
            {Object.entries(ORIGENS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="lg:col-span-2">
          Responsável
          <select name="responsavel" defaultValue={f.responsavel ?? ""} className="input mt-1">
            <option value="">Todos</option>
            {(pessoas ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </label>
        <label>Prazo de<input name="de" type="date" defaultValue={f.de} className="input mt-1" /></label>
        <label>até<input name="ate" type="date" defaultValue={f.ate} className="input mt-1" /></label>
        <div className="flex flex-wrap items-end gap-2">
          <button className="btn">Consultar</button>
          <a href={`/app/acoes/exportar?${query()}`} className="btn-ghost" download>Exportar</a>
        </div>
      </form>
      <ul className="mt-4 space-y-2">
        {acoes.map((a) => (
          <AcaoCard
            key={a.id}
            a={a}
            plano
            voltar={voltar}
            fx={a.fx}
            prazos={prazos.filter((m) => m.action_id === a.id)}
            podeReabrir={podeReabrir}
            evidencias={evidencias.filter((e) => e.action_id === a.id)}
          />
        ))}
        {!acoes.length && (
          <li className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Nenhuma ação neste filtro.
          </li>
        )}
      </ul>
    </div>
  );
}
