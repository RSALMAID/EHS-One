import Link from "next/link";
import { notFound } from "next/navigation";
import {
  adicionarEtapa,
  editarEtapa,
  entregarApr,
  excluirApr,
  novaRevisaoApr,
  removerEtapa,
  revisarApr,
  salvarCabecalhoApr,
} from "@/app/app/apr/actions";
import { Erro } from "@/components/Erro";
import { dataBR } from "@/lib/datas";
import { dataHora, numeroApr, numeroPt, PAPEIS, PERGUNTAS_REVISAO, podeAprovar, STATUS_APR, STATUS_PT, TIPOS_PT, VALIDACAO_ETAPA } from "@/lib/apr";
import { CamposEtapa } from "./CamposEtapa";
import { CompararRevisoes, type Retrato } from "./CompararRevisoes";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { NivelBadge, PROBABILIDADE, SEVERIDADE } from "@/lib/risco";
import { createClient } from "@/lib/supabase/server";
import { ResumoBlocos } from "./AprMontar";
import type { Blocos } from "@/lib/aprBlocos";
import { Participantes, type Assinante } from "./Participantes";

type Apr = {
  id: string;
  number: number;
  title: string;
  location: string | null;
  planned_on: string;
  description: string | null;
  status: string;
  created_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  sectors: { name: string } | null;
  equipment_tag: string | null;
  contractor_id: string | null;
  window_start: string | null;
  window_end: string | null;
  simultaneous_activities: string | null;
  interfaces: string | null;
  matrix_version: string;
  revision: number;
  revision_reason: string | null;
  contractors: { name: string } | null;
  blocos: Blocos | null;
};
type Etapa = {
  id: string;
  step: string;
  hazard: string;
  harm: string | null;
  severity: number;
  probability: number;
  level: number;
  controls: string;
  exposed: string | null;
  additional_controls: string | null;
  implement_owner_id: string | null;
  verify_owner_id: string | null;
  evidence_before_start: string | null;
  residual_severity: number | null;
  residual_probability: number | null;
  residual_level: number | null;
  stop_condition: string | null;
  validation_status: string;
};
type Revisao = { revision: number; reason: string; approved_at: string; hash: string; snapshot: Retrato };

const paraInput = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T") : "";

/** Tela da APR, igual na Gestão (base "/app") e no Meu EHS (base "/meu"). */
export async function AprDetalhe({ id, base, erro, comparar }: { id: string; base: "/app" | "/meu"; erro?: string; comparar?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const user = await usuarioLogado();
  const [{ data }, { data: etapas }, { data: assinaturas }, { data: pessoas }, { data: pts }, { data: revs }, { data: contratadas }] = await Promise.all([
    supabase
      .from("aprs")
      .select("id, number, title, location, planned_on, description, status, created_by, reviewed_at, review_notes, equipment_tag, contractor_id, window_start, window_end, simultaneous_activities, interfaces, matrix_version, revision, revision_reason, blocos, sectors(name), contractors(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("apr_steps").select("*").eq("apr_id", id).order("position"),
    supabase.from("task_signatures").select("id, worker_id, role, signed_at").eq("apr_id", id).order("created_at"),
    supabase.rpc("worker_directory", { p_org: org.id }),
    supabase.from("work_permits").select("id, number, kind, status").eq("apr_id", id),
    supabase.from("apr_revisions").select("revision, reason, approved_at, hash, snapshot").eq("apr_id", id).order("revision"),
    supabase.from("contractors").select("id, name").eq("organization_id", org.id).eq("active", true).order("name"),
  ]);
  if (!data) notFound();
  const apr = data as unknown as Apr;
  const lista = (etapas ?? []) as Etapa[];
  const voltar = `${base}/apr/${id}`;
  const nomes = new Map<string, string>(((pessoas ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const equipe = podeAprovar(org.role);
  const { data: podeAprovarApr } = await supabase.rpc("can_approve_apr", { p_org: org.id });
  const autor = apr.created_by === user?.id;
  const congelada = ["aprovada", "encerrada"].includes(apr.status);
  const editavel = !congelada && ((equipe) || (autor && ["rascunho", "reprovada"].includes(apr.status)));
  const revisoes = (revs ?? []) as unknown as Revisao[];
  const [de, para] = (comparar ?? "").split("-").map(Number);
  const rDe = revisoes.find((r) => r.revision === de);
  const rPara = revisoes.find((r) => r.revision === para);
  const afetadas = lista.filter((e) => e.validation_status === "afetada").length;
  const hidden = (
    <>
      <input type="hidden" name="id" value={apr.id} />
      <input type="hidden" name="voltar" value={voltar} />
    </>
  );

  return (
    <div>
      <div className="flex items-center justify-between print:hidden">
        <Link href={`${base}/apr`} className="text-sm text-emerald-700 underline">← APRs</Link>
        <div className="flex gap-2">
          <Link href={`${voltar}/imprimir`} className="btn-ghost">PDF e QR de consulta</Link>
        </div>
      </div>
      <h1 className="mt-3 text-xl font-bold">
        {numeroApr(apr.number)} · {apr.title}
      </h1>
      <p className="mt-1 text-sm text-slate-600">
        {STATUS_APR[apr.status]} · {dataBR(apr.planned_on)}
        {apr.sectors ? ` · ${apr.sectors.name}` : ""}
        {apr.location ? ` · ${apr.location}` : ""}
      </p>
      {apr.description && <p className="mt-2 text-sm">{apr.description}</p>}
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2 xl:grid-cols-3">
        <div><dt className="inline text-slate-400">Revisão vigente: </dt><dd className="inline">{apr.revision ? `R${apr.revision}` : "ainda não aprovada"}</dd></div>
        <div><dt className="inline text-slate-400">Janela prevista: </dt><dd className="inline">{apr.window_start ? `${dataHora(apr.window_start)} a ${dataHora(apr.window_end)}` : "não informada"}</dd></div>
        {apr.equipment_tag && <div><dt className="inline text-slate-400">Ativo: </dt><dd className="inline">{apr.equipment_tag}</dd></div>}
        {apr.contractors && <div><dt className="inline text-slate-400">Executante: </dt><dd className="inline">{apr.contractors.name}</dd></div>}
        {apr.simultaneous_activities && <div><dt className="inline text-slate-400">Atividades simultâneas: </dt><dd className="inline">{apr.simultaneous_activities}</dd></div>}
        {apr.interfaces && <div><dt className="inline text-slate-400">Interfaces: </dt><dd className="inline">{apr.interfaces}</dd></div>}
        <div className="col-span-full">
          <dt className="inline text-slate-400">Matriz de risco: </dt>
          <dd className="inline">
            {apr.matrix_version === "padrao_5x5_nao_validada"
              ? "padrão 5×5, não validada — os critérios requerem validação local pelo responsável técnico"
              : apr.matrix_version}
          </dd>
        </div>
      </dl>
      {apr.revision_reason && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Revisão em andamento: {apr.revision_reason}.
          {afetadas > 0 ? ` ${afetadas} etapa(s) afetada(s) precisam ser revisadas antes de enviar.` : ""}
        </p>
      )}
      {editavel && (
        <details className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">Editar cabeçalho (janela, ativo, executante…)</summary>
          <form action={salvarCabecalhoApr} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {hidden}
            <label className="sm:col-span-2">Tarefa<input name="titulo" required defaultValue={apr.title} className="input mt-1" /></label>
            <label>Data prevista<input name="data" type="date" defaultValue={apr.planned_on} className="input mt-1" /></label>
            <label>Local exato<input name="local" defaultValue={apr.location ?? ""} className="input mt-1" /></label>
            <label>Janela: início<input name="janela_inicio" type="datetime-local" defaultValue={paraInput(apr.window_start)} className="input mt-1" /></label>
            <label>Janela: fim<input name="janela_fim" type="datetime-local" defaultValue={paraInput(apr.window_end)} className="input mt-1" /></label>
            <label>Ativo (TAG)<input name="ativo" defaultValue={apr.equipment_tag ?? ""} className="input mt-1" /></label>
            <label>
              Empresa executante
              <select name="executante" defaultValue={apr.contractor_id ?? ""} className="input mt-1">
                <option value="">Própria empresa</option>
                {(contratadas ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="col-span-full">Descrição e limites da tarefa<textarea name="descricao" rows={2} defaultValue={apr.description ?? ""} className="input mt-1" /></label>
            <label>Atividades simultâneas<input name="simultaneas" defaultValue={apr.simultaneous_activities ?? ""} className="input mt-1" /></label>
            <label>Interfaces<input name="interfaces" defaultValue={apr.interfaces ?? ""} className="input mt-1" /></label>
            <div className="col-span-full"><button className="btn">Salvar cabeçalho</button></div>
          </form>
        </details>
      )}
      <Erro mensagem={erro} />
      <section className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Perigos e preparo (blocos)</h2>
          {editavel && <Link href={`${voltar}/montar`} className="btn-ghost print:hidden">Montar passo a passo</Link>}
        </div>
        <div className="mt-2"><ResumoBlocos blocos={apr.blocos ?? {}} /></div>
      </section>
      {apr.review_notes && (
        <p className={`mt-3 rounded-md px-3 py-2 text-sm ${apr.status === "reprovada" ? "bg-amber-50 text-amber-900" : "bg-slate-50"}`}>
          Revisão em {dataHora(apr.reviewed_at)}: {apr.review_notes}
        </p>
      )}

      <section className="mt-6">
        <h2 className="font-semibold">Etapas, perigos e controles</h2>
        <ol className="mt-2 space-y-2">
          {lista.map((e, i) => (
            <li key={e.id} className="rounded-xl border border-slate-200 bg-white shadow-sm p-3 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium">
                  {i + 1}. {e.step}
                </p>
                <NivelBadge nivel={e.level} />
              </div>
              <p className="mt-1"><span className="text-slate-500">Perigo:</span> {e.hazard}</p>
              {e.harm && <p><span className="text-slate-500">Pode causar:</span> {e.harm}</p>}
              <p className="text-xs text-slate-500">
                Severidade {SEVERIDADE[e.severity]} · Probabilidade {PROBABILIDADE[e.probability]}
              </p>
              <p className="mt-1"><span className="text-slate-500">Controles existentes:</span> {e.controls}</p>
              {e.exposed && <p><span className="text-slate-500">Expostos:</span> {e.exposed}</p>}
              {e.additional_controls && (
                <p>
                  <span className="text-slate-500">Controles adicionais:</span> {e.additional_controls}
                  <span className="text-xs text-slate-500">
                    {" "}(implementa: {nomes.get(e.implement_owner_id ?? "") ?? "—"}; verifica: {nomes.get(e.verify_owner_id ?? "") ?? "—"})
                  </span>
                </p>
              )}
              {e.evidence_before_start && <p><span className="text-slate-500">Evidência antes de iniciar:</span> {e.evidence_before_start}</p>}
              {e.residual_level != null && (
                <p className="flex items-center gap-2">
                  <span className="text-slate-500">Risco residual:</span> <NivelBadge nivel={e.residual_level} />
                  <span className="text-xs text-slate-500">
                    Severidade {SEVERIDADE[e.residual_severity ?? 0]} · Probabilidade {PROBABILIDADE[e.residual_probability ?? 0]}
                  </span>
                </p>
              )}
              {e.stop_condition && <p><span className="text-slate-500">Parar e reavaliar se:</span> {e.stop_condition}</p>}
              <p className="mt-1">
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${VALIDACAO_ETAPA[e.validation_status]?.cor ?? ""}`}>
                  {VALIDACAO_ETAPA[e.validation_status]?.rotulo ?? e.validation_status}
                </span>
              </p>
              {editavel && (
                <details className="mt-2 print:hidden">
                  <summary className="cursor-pointer text-xs text-emerald-800">Editar etapa</summary>
                  <form action={editarEtapa} className="mt-2 grid gap-3">
                    <input type="hidden" name="id" value={e.id} />
                    <input type="hidden" name="voltar" value={voltar} />
                    <CamposEtapa e={e} pessoas={pessoas ?? []} />
                    <div><button className="btn">Salvar etapa</button></div>
                  </form>
                </details>
              )}
              {editavel && (
                <form action={removerEtapa} className="mt-1 print:hidden">
                  <input type="hidden" name="id" value={e.id} />
                  <input type="hidden" name="voltar" value={voltar} />
                  <button className="text-xs text-red-600 hover:underline">Remover etapa</button>
                </form>
              )}
            </li>
          ))}
          {!lista.length && <li className="text-sm text-slate-500">Nenhuma etapa ainda.</li>}
        </ol>

        {editavel && (
          <details className="mt-3 rounded-xl border border-slate-200 bg-white shadow-sm p-3 print:hidden" open={!lista.length}>
            <summary className="cursor-pointer text-sm font-medium text-emerald-800">+ Adicionar etapa</summary>
            <form action={adicionarEtapa} className="mt-3 grid gap-3 text-sm">
              <input type="hidden" name="apr" value={apr.id} />
              <input type="hidden" name="voltar" value={voltar} />
              <CamposEtapa pessoas={pessoas ?? []} />
              <div>
                <button className="btn">Adicionar</button>
              </div>
            </form>
          </details>
        )}
      </section>

      <Participantes
        alvo={{ apr: apr.id }}
        assinaturas={(assinaturas ?? []) as Assinante[]}
        pessoas={pessoas ?? []}
        meuWorkerId={org.workerId}
        podeEditar={editavel}
        podeAssinar={apr.status !== "encerrada"}
        voltar={voltar}
        equipe={equipe && base === "/app"}
        papeis={["emitente", "responsavel", "executante"]}
      />

      {!!pts?.length && (
        <section className="mt-6 text-sm">
          <h2 className="font-semibold">Permissões de trabalho desta APR</h2>
          <ul className="mt-1 list-disc pl-5">
            {pts.map((p) => (
              <li key={p.id}>
                <Link href={`${base}/pt/${p.id}`} className="underline">
                  {numeroPt(p.number)} · {TIPOS_PT[p.kind]?.nome}
                </Link>{" "}
                · {STATUS_PT[p.status]}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6 flex flex-wrap gap-3 print:hidden">
        {(autor || equipe) && ["rascunho", "reprovada"].includes(apr.status) && (
          <Link href={`${voltar}/montar?passo=7`} className="btn">Assinar e finalizar</Link>
        )}
        {(equipe || autor) && apr.status === "aprovada" && (
          <a href="#nova-revisao" className="btn-ghost">Nova versão</a>
        )}
        {(autor || equipe) && ["rascunho", "reprovada"].includes(apr.status) && (
          <form action={excluirApr}>
            {hidden}
            <button className="text-sm text-red-600 hover:underline">Excluir APR</button>
          </form>
        )}
      </section>

      {apr.status === "aguardando_aprovacao" && !podeAprovarApr && (
        <p className="mt-6 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600 print:hidden">
          Aguardando a aprovação de quem tem a permissão “aprovar APR” (proprietário, administrador de SSMA ou pessoa autorizada).
        </p>
      )}
      {podeAprovarApr && apr.status === "aguardando_aprovacao" && (
        <form action={revisarApr} className="mt-6 grid gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm print:hidden">
          {hidden}
          <p className="font-medium">Revisão da equipe de segurança</p>
          <textarea name="notas" rows={2} className="input" placeholder="Observações (obrigatório para devolver)" />
          <div className="flex gap-2">
            <button name="decisao" value="aprovar" className="btn">Aprovar</button>
            <button name="decisao" value="devolver" className="btn-ghost">Devolver para ajuste</button>
          </div>
        </form>
      )}

      {apr.status === "aprovada" && (
        <details id="entrega" className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">Entregar a tarefa (encerra a APR)</summary>
          <form action={entregarApr} className="mt-3 grid gap-3">
            {hidden}
            <p className="text-slate-600">Depois da entrega não é possível criar nova versão desta APR.</p>
            <label className="flex items-center gap-2"><input type="checkbox" name="local_seguro" className="accent-emerald-700" /> O local está em condição segura</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="area_limpa" className="accent-emerald-700" /> A área está limpa</label>
            <label>Recebido por *<input name="recebido_por" className="input mt-1" /></label>
            <div><button className="btn">Entregar a tarefa</button></div>
          </form>
        </details>
      )}

      {(equipe || autor) && apr.status === "aprovada" && (
        <details id="nova-revisao" className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">Criar nova versão desta APR</summary>
          <form action={novaRevisaoApr} className="mt-3 grid gap-3">
            {hidden}
            <p className="text-slate-600">
              A APR volta para rascunho e a aba Geral fica travada (é a mesma atividade). A versão R{apr.revision} continua guardada e legível,
              com as assinaturas dela. A equipe continua na lista, mas <strong>todos assinam de novo</strong>: a nova versão só finaliza com as
              assinaturas novas do Emissor e do Responsável. As avaliações voltam como “pendente”.
            </p>
            <label>Motivo da revisão *<input name="motivo" className="input mt-1" /></label>
            {PERGUNTAS_REVISAO.map(([k, texto]) => (
              <fieldset key={k} className="rounded-md border border-slate-200 p-3">
                <legend className="px-1">{texto} *</legend>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1"><input type="radio" name={`q_${k}`} value="nao" /> Não</label>
                  <label className="flex items-center gap-1"><input type="radio" name={`q_${k}`} value="sim" /> Sim</label>
                </div>
                <input name={`j_${k}`} className="input mt-2" placeholder="Justificativa (obrigatória se a resposta for Sim)" />
              </fieldset>
            ))}
            <fieldset className="rounded-md border border-slate-200 p-3">
              <legend className="px-1">Etapas afetadas (precisam ser editadas antes de reenviar)</legend>
              {lista.map((e, i) => (
                <label key={e.id} className="mt-1 flex items-center gap-2">
                  <input type="checkbox" name="afetada" value={e.id} /> {i + 1}. {e.step}
                </label>
              ))}
            </fieldset>
            <div><button className="btn">Abrir revisão</button></div>
          </form>
        </details>
      )}

      {revisoes.length > 0 && (
        <section className="mt-8 text-sm">
          <h2 className="font-semibold">Histórico de versões</h2>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
            {revisoes.map((r) => (
              <li key={r.revision} className="px-4 py-2">
                <p className="font-medium">R{r.revision} · {dataHora(r.approved_at)}</p>
                <p className="text-slate-600">{r.reason}</p>
                {r.snapshot?.assinaturas && r.snapshot.assinaturas.length > 0 && (
                  <p className="text-xs text-slate-600">
                    Assinaram:{" "}
                    {r.snapshot.assinaturas
                      .map((x) => `${x.nome} (${PAPEIS[x.papel] ?? x.papel}${x.assinada_em ? `, ${dataHora(x.assinada_em)}` : ", sem assinar"})`)
                      .join(" · ")}
                  </p>
                )}
                <p className="break-all font-mono text-[10px] text-slate-400">hash {r.hash}</p>
              </li>
            ))}
          </ul>
          {revisoes.length > 1 && (
            <p className="mt-3 flex flex-wrap items-center gap-3 print:hidden">
              <span className="text-slate-500">Comparar:</span>
              {revisoes.slice(1).map((r, i) => (
                <Link key={r.revision} href={`${voltar}?comparar=${revisoes[i].revision}-${r.revision}#comparar`} className="text-emerald-700 underline">
                  R{revisoes[i].revision} → R{r.revision}
                </Link>
              ))}
            </p>
          )}
          {rDe && rPara && (
            <div id="comparar" className="mt-4 scroll-mt-20">
              <CompararRevisoes de={rDe.snapshot} para={rPara.snapshot} nDe={rDe.revision} nPara={rPara.revision} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
