import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { Erro } from "@/components/Erro";
import { AVISO_PGR } from "@/lib/matriz";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { publicarRevisao } from "../actions";

type Props = { searchParams: Promise<{ erro?: string; ok?: string }> };

const rev = (n: number) => `Rev. ${String(n).padStart(2, "0")}`;

/** Revisões do inventário: cópias fixas publicadas, que não mudam depois. */
export default async function RevisoesPage({ searchParams }: Props) {
  const { erro, ok } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: revisoes, error }, { data: pessoas }] = await Promise.all([
    supabase
      .from("pgr_revisions")
      .select("id, number, reason, risk_count, published_by, published_at")
      .eq("organization_id", org.id)
      .order("number", { ascending: false }),
    supabase.rpc("org_people", { p_org: org.id }),
  ]);
  const nome = (id: string | null) =>
    ((pessoas ?? []) as { user_id: string; full_name: string }[]).find((p) => p.user_id === id)?.full_name ?? "—";
  const admin = ehAdministrador(org.role);
  const proxima = (revisoes?.[0]?.number ?? 0) + 1;

  return (
    <div>
      <Link href="/app/pgr" className="text-sm text-emerald-700 underline">← GRO / PGR</Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo">Revisões do inventário</h1>
          <p className="mt-1 text-sm text-slate-600">
            Cada revisão guarda uma cópia fixa do inventário, da matriz e das ações daquele dia. O que mudar depois não altera
            as revisões já publicadas.
          </p>
        </div>
        <a href="/app/pgr/exportar" className="btn-ghost">Excel da situação atual</a>
      </div>
      <AvisoBanco erros={[error]} script="0055_v1_pgr.sql" />
      <Erro mensagem={erro} />
      {ok && <p className="mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">{rev(Number(ok))} publicada.</p>}

      {admin && !error && (
        <form action={publicarRevisao} className="mt-6 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          <label className="min-w-64 flex-1">
            Motivo da {rev(proxima)}
            <input name="motivo" required className="input mt-1" placeholder="Ex.: emissão inicial, mudança de processo, revisão anual" />
          </label>
          <button className="btn">Publicar {rev(proxima)}</button>
        </form>
      )}

      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs text-slate-500">
              <th className="py-2 pr-3">Revisão</th>
              <th className="py-2 pr-3">Publicada em</th>
              <th className="py-2 pr-3">Por</th>
              <th className="py-2 pr-3">Motivo</th>
              <th className="py-2 pr-3">Riscos</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {(revisoes ?? []).map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{rev(r.number)}</td>
                <td className="py-2 pr-3">{new Date(r.published_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
                <td className="py-2 pr-3">{nome(r.published_by)}</td>
                <td className="py-2 pr-3">{r.reason}</td>
                <td className="py-2 pr-3">{r.risk_count}</td>
                <td className="py-2"><a href={`/app/pgr/exportar?rev=${r.number}`} className="text-emerald-700 underline">Excel</a></td>
              </tr>
            ))}
            {!error && !revisoes?.length && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">Nenhuma revisão publicada ainda.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-slate-500">{AVISO_PGR}</p>
    </div>
  );
}
