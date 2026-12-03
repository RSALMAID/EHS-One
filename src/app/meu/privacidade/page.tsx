import { Erro } from "@/components/Erro";
import { AREAS_ACESSO, textoTermo, VERSAO_TERMO } from "@/lib/lgpd";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { aceitarTermo, revogarTermo } from "./actions";

type Props = { searchParams: Promise<{ erro?: string }> };

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function PrivacidadePage({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const wid = org.workerId ?? "";
  const [{ data: aceites, error: falha }, { data: acessos }] = await Promise.all([
    supabase
      .from("privacy_consents")
      .select("id, term_version, accepted_at, revoked_at")
      .eq("worker_id", wid)
      .order("accepted_at", { ascending: false }),
    supabase
      .from("health_access_log")
      .select("id, viewer, viewer_role, area, accessed_at")
      .eq("worker_id", wid)
      .order("accessed_at", { ascending: false })
      .limit(50),
  ]);
  const ativo = (aceites ?? []).find((a) => a.term_version === VERSAO_TERMO && !a.revoked_at);
  const texto = textoTermo(org.name);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Privacidade e meus dados</h1>
      <Erro mensagem={erro} />
      {falha ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          Esta parte ainda não foi ativada pela empresa.
        </p>
      ) : (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <div className="whitespace-pre-line text-slate-700">{texto}</div>
            {ativo ? (
              <div className="mt-4 space-y-2">
                <p className="font-medium text-emerald-800">Você aceitou este termo em {quando(ativo.accepted_at)}.</p>
                <form action={revogarTermo}>
                  <button className="text-sm text-red-700 underline">Revogar meu consentimento</button>
                </form>
              </div>
            ) : (
              <form action={aceitarTermo} className="mt-4 space-y-3">
                <label className="flex items-start gap-2">
                  <input type="checkbox" name="ciente" className="mt-1" />
                  <span>Li o termo e concordo.</span>
                </label>
                <button className="btn w-full">Aceitar</button>
              </form>
            )}
          </section>

          <section>
            <h2 className="font-semibold">Quem abriu meus dados de saúde</h2>
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
              {(acessos ?? []).map((a) => (
                <li key={a.id} className="px-4 py-2">
                  <p>{a.viewer}</p>
                  <p className="text-xs text-slate-500">
                    {AREAS_ACESSO[a.area] ?? a.area} · {quando(a.accessed_at)}
                  </p>
                </li>
              ))}
              {!acessos?.length && <li className="px-4 py-4 text-center text-slate-500">Nenhum acesso registrado.</li>}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
