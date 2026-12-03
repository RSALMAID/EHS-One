import Link from "next/link";
import { notFound } from "next/navigation";
import { AvisoBanco } from "@/components/AvisoBanco";
import { AREAS_ACESSO, veAcessos, VERSAO_TERMO } from "@/lib/lgpd";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<{ trabalhador?: string }> };

type Acesso = {
  id: number;
  viewer: string;
  viewer_role: string | null;
  area: string;
  accessed_at: string;
  worker_id: string;
  workers: { full_name: string } | null;
};

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function AcessosPage({ searchParams }: Props) {
  const { trabalhador } = await searchParams;
  const org = await requireOrg();
  if (!veAcessos(org.role)) notFound();
  const supabase = await createClient();
  let consulta = supabase
    .from("health_access_log")
    .select("id, viewer, viewer_role, area, accessed_at, worker_id, workers(full_name)")
    .eq("organization_id", org.id)
    .order("accessed_at", { ascending: false })
    .limit(500);
  if (trabalhador) consulta = consulta.eq("worker_id", trabalhador);
  const [{ data, error: falha }, { data: termos }, { count: ativos }] = await Promise.all([
    consulta,
    supabase
      .from("privacy_consents")
      .select("worker_id")
      .eq("organization_id", org.id)
      .eq("term_version", VERSAO_TERMO)
      .is("revoked_at", null),
    supabase
      .from("workers")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org.id)
      .eq("active", true)
      .not("user_id", "is", null),
  ]);
  const lista = (data ?? []) as unknown as Acesso[];
  const aceitos = new Set((termos ?? []).map((t) => t.worker_id)).size;

  return (
    <div>
      <Link href="/app/saude" className="text-sm text-emerald-700 underline">← Saúde ocupacional</Link>
      <h1 className="titulo mt-3">Acessos a dados de saúde (LGPD)</h1>
      <p className="subtitulo">
        Cada vez que alguém da equipe abre o prontuário de saúde de um trabalhador, fica registrado aqui, sem possibilidade
        de alterar ou apagar. O trabalhador vê no Meu EHS quem abriu os dados dele.
      </p>
      <AvisoBanco erros={[falha]} script="0028_lgpd.sql" />

      {!falha && (
        <>
          <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            Termo de ciência e consentimento (versão {VERSAO_TERMO}): <strong>{aceitos}</strong> de{" "}
            <strong>{ativos ?? 0}</strong> trabalhadores com acesso ao Meu EHS já aceitaram.
          </p>

          {trabalhador && (
            <p className="mt-4 text-sm">
              Filtrando um trabalhador. <Link href="/app/saude/acessos" className="text-emerald-700 underline">Ver todos</Link>
            </p>
          )}
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2">Quando</th>
                  <th className="px-3 py-2">Quem abriu</th>
                  <th className="px-3 py-2">Perfil</th>
                  <th className="px-3 py-2">Dados de</th>
                  <th className="px-3 py-2">Tela</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lista.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap px-3 py-2">{quando(a.accessed_at)}</td>
                    <td className="px-3 py-2">{a.viewer}</td>
                    <td className="px-3 py-2">{a.viewer_role ?? "—"}</td>
                    <td className="px-3 py-2">
                      <Link href={`/app/saude/acessos?trabalhador=${a.worker_id}`} className="underline">
                        {a.workers?.full_name ?? "—"}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{AREAS_ACESSO[a.area] ?? a.area}</td>
                  </tr>
                ))}
                {!lista.length && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">Nenhum acesso registrado ainda.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
