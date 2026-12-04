import { AvisoBanco } from "@/components/AvisoBanco";
import { FormRecusa } from "@/components/recusa/FormRecusa";
import { ABERTAS, numeroFrente } from "@/lib/frentes";
import { requireOrg } from "@/lib/org";
import { AVISO_EMERGENCIA_PADRAO, numeroRecusa, STATUS_RECUSA } from "@/lib/recusas";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";

type Minha = {
  id: string;
  number: number;
  status: string;
  reported_at: string;
  location: string;
  activity_description: string;
  feedback: string | null;
  feedback_channel: string | null;
  feedback_at: string | null;
};

/** Tela de recusa, igual no Meu EHS e no portal do terceiro. */
export async function RecusaPagina() {
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: emerg }, { data: minhas, error }, setores, { data: contratadas }, { data: frentes }] = await Promise.all([
    supabase.from("organizations").select("emergency_notice, emergency_phone").eq("id", org.id).maybeSingle(),
    supabase.rpc("my_refusals", { p_org: org.id }),
    opcoesSetor(org.id),
    supabase.from("contractors").select("id, name").eq("organization_id", org.id).eq("active", true).order("name"),
    supabase
      .from("work_fronts")
      .select("id, number, title")
      .eq("organization_id", org.id)
      .in("status", ABERTAS)
      .order("number", { ascending: false })
      .limit(50),
  ]);
  const lista = (minhas ?? []) as Minha[];

  return (
    <div>
      <h1 className="text-xl font-bold">Recusar atividade por risco</h1>
      <div role="note" className="mt-3 rounded-lg border-2 border-red-300 bg-red-50 p-3 text-sm text-red-900">
        <p className="font-semibold">{emerg?.emergency_notice ?? AVISO_EMERGENCIA_PADRAO}</p>
        {emerg?.emergency_phone && (
          <a href={`tel:${emerg.emergency_phone.replace(/[^\d+]/g, "")}`} className="mt-1 inline-block text-base font-bold underline">
            {emerg.emergency_phone}
          </a>
        )}
      </div>
      <p className="mt-3 text-sm text-slate-600">
        Registre aqui quando você não vai executar ou continuar uma atividade por causa de um risco. O registro não muda a
        APR, a PT nem a frente, e não autoriza ninguém a retomar: a equipe de segurança recebe, avalia e dá a devolutiva.
      </p>
      <AvisoBanco erros={[error]} script="0037_recusa.sql" />
      {!error && (
        <div className="mt-4">
          <FormRecusa
            setores={setores}
            contratadas={(contratadas ?? []).map((c) => ({ id: c.id, label: c.name }))}
            frentes={(frentes ?? []).map((f) => ({ id: f.id, label: `${numeroFrente(f.number)} · ${f.title}` }))}
          />
        </div>
      )}

      <h2 className="mt-6 font-semibold">Minhas recusas</h2>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((r) => {
          const st = STATUS_RECUSA[r.status];
          return (
            <li key={r.id} className="px-4 py-3">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-slate-500">{numeroRecusa(r.number)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st?.cor ?? ""}`}>{st?.rotulo ?? r.status}</span>
              </p>
              <p className="mt-1 font-medium">{r.activity_description}</p>
              <p className="text-slate-500">
                {r.location} · {new Date(r.reported_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}
              </p>
              {r.feedback && (
                <p className="mt-2 rounded-md bg-slate-50 p-2">
                  <span className="font-medium">Devolutiva:</span> {r.feedback}
                  <span className="block text-xs text-slate-500">por {r.feedback_channel}</span>
                </p>
              )}
            </li>
          );
        })}
        {!lista.length && <li className="px-4 py-4 text-center text-slate-500">Nenhuma recusa registrada por você.</li>}
      </ul>
    </div>
  );
}
