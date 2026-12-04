import Link from "next/link";
import { notFound } from "next/navigation";
import { Erro } from "@/components/Erro";
import { numero } from "@/lib/acoes";
import { numeroApr, numeroPt } from "@/lib/apr";
import { numeroEvento } from "@/lib/eventos";
import { numeroFrente } from "@/lib/frentes";
import { requireOrg } from "@/lib/org";
import { desde, numeroRecusa, SITUACAO_ATIVIDADE, STATUS_RECUSA } from "@/lib/recusas";
import { createClient } from "@/lib/supabase/server";
import { acaoRecusa } from "../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; salvo?: string }> };

type Recusa = {
  id: string;
  number: number;
  status: string;
  reported_at: string;
  location: string;
  activity_description: string;
  condition_reason: string;
  activity_situation: string;
  situation_evidence: string | null;
  immediate_measure_reported: string | null;
  executor_name: string | null;
  identity_visibility: string;
  received_at: string | null;
  handler_name: string | null;
  assessment: string | null;
  forwarding: string | null;
  analysis_evidence: string | null;
  event_id: string | null;
  apr_id: string | null;
  permit_id: string | null;
  action_id: string | null;
  feedback: string | null;
  feedback_channel: string | null;
  feedback_at: string | null;
  reopen_reason: string | null;
  closed_at: string | null;
  sectors: { name: string } | null;
  work_fronts: { id: string; number: number; title: string } | null;
  contractors: { name: string } | null;
};

const COLUNAS =
  "id, number, status, reported_at, location, activity_description, condition_reason, activity_situation, situation_evidence, immediate_measure_reported, executor_name, identity_visibility, received_at, handler_name, assessment, forwarding, analysis_evidence, event_id, apr_id, permit_id, action_id, feedback, feedback_channel, feedback_at, reopen_reason, closed_at, sectors(name), work_fronts(id, number, title), contractors!risk_refusals_executor_contractor_id_fkey(name)";

const hora = (v: string | null) => (v ? new Date(v).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—");

export default async function RecusaPage({ params, searchParams }: Props) {
  const [{ id }, { erro, salvo }] = await Promise.all([params, searchParams]);
  await requireOrg();
  const supabase = await createClient();
  const { data } = await supabase.from("risk_refusals").select(COLUNAS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const r = data as unknown as Recusa;
  const [{ data: quem }, { data: arquivos }, { data: historico }, ev, apr, pt, ac] = await Promise.all([
    supabase.rpc("refusal_reporter", { p_id: id }),
    supabase.from("risk_refusal_files").select("id, file_path, file_name, kind").eq("refusal_id", id).order("created_at"),
    supabase.from("risk_refusal_history").select("id, from_status, to_status, note, at").eq("refusal_id", id).order("at"),
    r.event_id ? supabase.from("events").select("id, number").eq("id", r.event_id).maybeSingle() : { data: null },
    r.apr_id ? supabase.from("aprs").select("id, number").eq("id", r.apr_id).maybeSingle() : { data: null },
    r.permit_id ? supabase.from("work_permits").select("id, number").eq("id", r.permit_id).maybeSingle() : { data: null },
    r.action_id ? supabase.from("actions").select("id, number").eq("id", r.action_id).maybeSingle() : { data: null },
  ]);
  const caminhos = (arquivos ?? []).map((a) => a.file_path);
  const { data: urls } = caminhos.length
    ? await supabase.storage.from("evidencias").createSignedUrls(caminhos, 3600)
    : { data: [] };
  const url = new Map((urls ?? []).map((u) => [u.path, u.signedUrl]));
  const autor = quem as { restrita?: boolean; nome?: string; contratada?: string; proprio?: boolean } | null;
  const st = STATUS_RECUSA[r.status];
  const editaTratamento = r.status === "recebida" || r.status === "em_tratamento";

  const Oculto = ({ acao }: { acao: string }) => (
    <>
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="de" value={r.status} />
      <input type="hidden" name="acao" value={acao} />
    </>
  );

  return (
    <div>
      <Link href="/app/recusas" className="text-sm text-emerald-700 underline">← Recusas</Link>
      <h1 className="mt-3 flex flex-wrap items-center gap-2 text-2xl font-bold">
        {numeroRecusa(r.number)}
        <span className={`rounded-full px-2 py-0.5 text-sm font-medium ${st?.cor ?? ""}`}>{st?.rotulo ?? r.status}</span>
      </h1>
      <p className="text-sm text-slate-600">
        Registrada em {hora(r.reported_at)} ({desde(r.reported_at)}) ·{" "}
        {autor?.restrita
          ? "nome restrito por escolha de quem registrou"
          : autor?.nome
            ? `por ${autor.nome}${autor.contratada ? ` (${autor.contratada})` : ""}`
            : "autor não disponível"}
      </p>
      <Erro mensagem={erro} />
      {salvo && <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Salvo.</p>}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <h2 className="font-semibold">Relato original (não muda)</h2>
          <dl className="mt-2 space-y-2">
            <div><dt className="text-slate-500">O que estava sendo feito</dt><dd className="whitespace-pre-wrap">{r.activity_description}</dd></div>
            <div><dt className="text-slate-500">Local</dt><dd>{[r.location, r.sectors?.name].filter(Boolean).join(" · ")}</dd></div>
            {r.work_fronts && (
              <div>
                <dt className="text-slate-500">Frente</dt>
                <dd>
                  <Link href={`/app/frentes/${r.work_fronts.id}`} className="text-emerald-700 underline">
                    {numeroFrente(r.work_fronts.number)} · {r.work_fronts.title}
                  </Link>
                </dd>
              </div>
            )}
            <div><dt className="text-slate-500">Condição que motivou</dt><dd className="whitespace-pre-wrap">{r.condition_reason}</dd></div>
            <div>
              <dt className="text-slate-500">Situação da atividade (como informado)</dt>
              <dd>
                {SITUACAO_ATIVIDADE[r.activity_situation] ?? r.activity_situation}
                {r.situation_evidence ? ` · evidência: ${r.situation_evidence}` : ""}
              </dd>
            </div>
            {r.immediate_measure_reported && (
              <div><dt className="text-slate-500">Medida imediata (como informado, sem confirmação técnica)</dt><dd>{r.immediate_measure_reported}</dd></div>
            )}
            {(r.contractors || r.executor_name) && (
              <div><dt className="text-slate-500">Empresa que executa</dt><dd>{[r.contractors?.name, r.executor_name].filter(Boolean).join(" · ")}</dd></div>
            )}
          </dl>
          {(arquivos ?? []).length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {(arquivos ?? []).map((a) =>
                url.get(a.file_path) ? (
                  <a key={a.id} href={url.get(a.file_path)!} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url.get(a.file_path)!} alt={a.file_name ?? "foto"} className="h-24 rounded border border-slate-200 object-cover" />
                  </a>
                ) : null,
              )}
            </div>
          )}
        </section>

        <section className="space-y-4 text-sm">
          <h2 className="font-semibold">Tratamento</h2>
          {r.status === "registrada" && (
            <form action={acaoRecusa} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <Oculto acao="receber" />
              <p>Confirme que a equipe recebeu esta recusa. A hora do recebimento fica registrada.</p>
              <button className="btn mt-3">Confirmar recebimento</button>
            </form>
          )}

          {r.status !== "registrada" && !editaTratamento && (
            <dl className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div><dt className="text-slate-500">Responsável</dt><dd>{r.handler_name ?? "—"}</dd></div>
              <div><dt className="text-slate-500">Avaliação da condição</dt><dd className="whitespace-pre-wrap">{r.assessment ?? "—"}</dd></div>
              <div><dt className="text-slate-500">Encaminhamento</dt><dd>{r.forwarding ?? "—"}</dd></div>
              <div><dt className="text-slate-500">Evidência da análise</dt><dd>{r.analysis_evidence ?? "—"}</dd></div>
            </dl>
          )}

          {editaTratamento && (
            <form action={acaoRecusa} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
              <Oculto acao="tratar" />
              <label className="sm:col-span-2">
                Responsável pelo tratamento *
                <input name="handler_name" defaultValue={r.handler_name ?? ""} className="input mt-1" />
              </label>
              <label className="sm:col-span-2">
                Avaliação da condição (obrigatória para encerrar)
                <textarea name="assessment" defaultValue={r.assessment ?? ""} rows={3} className="input mt-1" />
              </label>
              <label>
                Encaminhamento
                <input name="forwarding" defaultValue={r.forwarding ?? ""} className="input mt-1" />
              </label>
              <label>
                Evidência da análise
                <input name="analysis_evidence" defaultValue={r.analysis_evidence ?? ""} className="input mt-1" />
              </label>
              <p className="text-xs text-slate-500 sm:col-span-2">
                Vínculos pelo número (deixe vazio para não ligar). Ligar não muda o tipo da recusa nem o estado do outro registro.
              </p>
              <label>
                Evento ou desvio (E-)
                <input name="event_number" defaultValue={ev.data?.number ?? ""} inputMode="numeric" className="input mt-1" />
              </label>
              <label>
                APR
                <input name="apr_number" defaultValue={apr.data?.number ?? ""} inputMode="numeric" className="input mt-1" />
              </label>
              <label>
                PT
                <input name="permit_number" defaultValue={pt.data?.number ?? ""} inputMode="numeric" className="input mt-1" />
              </label>
              <label>
                Ação do plano de ação
                <input name="action_number" defaultValue={ac.data?.number ?? ""} inputMode="numeric" className="input mt-1" />
              </label>
              <div className="sm:col-span-2">
                <button className="btn">{r.status === "recebida" ? "Iniciar tratamento" : "Salvar tratamento"}</button>
              </div>
            </form>
          )}

          {(ev.data || apr.data || pt.data || ac.data) && (
            <p className="flex flex-wrap gap-3">
              {ev.data && <Link href={`/app/eventos/${ev.data.id}`} className="text-emerald-700 underline">{numeroEvento(ev.data.number)}</Link>}
              {apr.data && <Link href={`/app/apr/${apr.data.id}`} className="text-emerald-700 underline">{numeroApr(apr.data.number)}</Link>}
              {pt.data && <Link href={`/app/pt/${pt.data.id}`} className="text-emerald-700 underline">{numeroPt(pt.data.number)}</Link>}
              {ac.data && <span className="text-slate-700">Ação {numero(ac.data.number)}</span>}
            </p>
          )}

          {r.status === "em_tratamento" && (
            <form action={acaoRecusa} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <Oculto acao="devolutiva" />
              <p className="font-medium">Devolutiva a quem registrou</p>
              <label>
                O que foi feito ou decidido *
                <textarea name="feedback" rows={3} className="input mt-1" />
              </label>
              <label>
                Canal usado para dar o retorno *
                <input name="feedback_channel" className="input mt-1" placeholder="Ex.: conversa no DDS, telefone, Meu EHS" />
              </label>
              <p className="text-xs text-slate-500">Quem registrou vê esta devolutiva na tela de recusa do celular.</p>
              <div>
                <button className="btn">Registrar devolutiva</button>
              </div>
            </form>
          )}

          {r.feedback && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="font-medium">Devolutiva</p>
              <p className="mt-1 whitespace-pre-wrap">{r.feedback}</p>
              <p className="text-xs text-slate-500">por {r.feedback_channel} · {hora(r.feedback_at)}</p>
            </div>
          )}

          {r.status === "devolutiva_registrada" && (
            <form action={acaoRecusa} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <Oculto acao="encerrar" />
              <p>Encerrar a recusa. A retomada da atividade, se houver, é decisão registrada à parte por pessoa autorizada.</p>
              <button className="btn mt-3">Encerrar</button>
            </form>
          )}

          {r.status === "encerrada" && (
            <form action={acaoRecusa} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <Oculto acao="reabrir" />
              <label>
                Motivo da reabertura *
                <input name="reason" className="input mt-1" />
              </label>
              <div>
                <button className="btn-ghost">Reabrir</button>
              </div>
            </form>
          )}

          <div>
            <h3 className="font-medium">Histórico</h3>
            <ol className="mt-1 space-y-1 text-slate-600">
              {(historico ?? []).map((h) => (
                <li key={h.id}>
                  {hora(h.at)} · {STATUS_RECUSA[h.to_status]?.rotulo ?? h.to_status}
                  {h.note ? ` · ${h.note}` : ""}
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}
