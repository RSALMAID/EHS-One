import Link from "next/link";
import { notFound } from "next/navigation";
import {
  adicionarEtapa,
  cancelarApr,
  editarEtapa,
  entregarApr,
  enviarApr,
  excluirApr,
  iniciarApr,
  novaRevisaoApr,
  removerEtapa,
  salvarCabecalhoApr,
  trazerRiscosPgr,
  voltarRascunhoApr,
} from "@/app/app/apr/actions";
import { NivelFaixa } from "@/components/MatrizRisco";
import { Erro } from "@/components/Erro";
import { dataBR } from "@/lib/datas";
import {
  APR_EM_RASCUNHO, APR_VALIDA, COR_STATUS_APR, dataHora, numeroApr, numeroPt, PAPEIS, PERGUNTAS_REVISAO, podeAprovar, situacaoApr,
  STATUS_APR, STATUS_PT, TIPOS_PT, VALIDACAO_ETAPA,
} from "@/lib/apr";
import { expirarAprs, lerFluxoApr, matrizDaApr, rotuloNota } from "@/lib/aprFluxo";
import { TIPOS_RISCO } from "@/lib/risco";
import { CamposEtapa } from "./CamposEtapa";
import { CompararRevisoes, type Retrato } from "./CompararRevisoes";
import { requireOrg, usuarioLogado } from "@/lib/org";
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
  window_start: string | null;
  window_end: string | null;
  simultaneous_activities: string | null;
  interfaces: string | null;
  matrix_version: string;
  revision: number;
  revision_reason: string | null;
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
  risk_id?: string | null;
};
type Revisao = { revision: number; reason: string; approved_at: string; hash: string; snapshot: Retrato };

type RiscoPgr = {
  id: string;
  risk_type: string;
  hazard: string;
  possible_harm: string | null;
  severity: number;
  probability: number;
  level: number;
  existing_controls: string | null;
  epis: string[];
};

/** Riscos de uma atividade do PGR, com os EPIs ligados a cada um. */
async function riscosDaAtividade(supabase: Awaited<ReturnType<typeof createClient>>, atividade: string): Promise<RiscoPgr[]> {
  const { data } = await supabase
    .from("risks")
    .select("id, risk_type, hazard, possible_harm, severity, probability, level, existing_controls")
    .eq("activity_id", atividade)
    .order("level", { ascending: false });
  const riscos = (data ?? []) as Omit<RiscoPgr, "epis">[];
  const { data: ligacoes } = riscos.length
    ? await supabase.from("ppe_risks").select("risk_id, ppe_items(name, ca_number)").in("risk_id", riscos.map((r) => r.id))
    : { data: [] };
  const epis = new Map<string, string[]>();
  for (const l of (ligacoes ?? []) as unknown as { risk_id: string; ppe_items: { name: string; ca_number: string | null } | null }[]) {
    if (!l.ppe_items) continue;
    epis.set(l.risk_id, [...(epis.get(l.risk_id) ?? []), l.ppe_items.ca_number ? `${l.ppe_items.name} (CA ${l.ppe_items.ca_number})` : l.ppe_items.name]);
  }
  return riscos.map((r) => ({ ...r, epis: epis.get(r.id) ?? [] }));
}

const paraInput = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T") : "";

/** Tela da APR, igual na Gestão (base "/app") e no Meu EHS (base "/meu"). */
export async function AprDetalhe({
  id, base, erro, comparar, pgr,
}: { id: string; base: "/app" | "/meu"; erro?: string; comparar?: string; pgr?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const [user] = await Promise.all([usuarioLogado(), expirarAprs(supabase, org.id)]);
  const [{ data }, { data: etapas }, { data: assinaturas }, { data: pessoas }, { data: pts }, { data: revs }] = await Promise.all([
    supabase
      .from("aprs")
      .select("id, number, title, location, planned_on, description, status, created_by, reviewed_at, review_notes, equipment_tag, window_start, window_end, simultaneous_activities, interfaces, matrix_version, revision, revision_reason, blocos, sectors(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("apr_steps").select("*").eq("apr_id", id).order("position"),
    supabase.from("task_signatures").select("id, worker_id, role, signed_at").eq("apr_id", id).order("created_at"),
    supabase.rpc("worker_directory", { p_org: org.id }),
    supabase.from("work_permits").select("id, number, kind, status").eq("apr_id", id),
    supabase.from("apr_revisions").select("revision, reason, approved_at, hash, snapshot").eq("apr_id", id).order("revision"),
  ]);
  if (!data) notFound();
  const apr = data as unknown as Apr;
  const lista = (etapas ?? []) as Etapa[];
  const fluxo = (await lerFluxoApr(supabase, [id])).get(id);
  const matriz = await matrizDaApr(supabase, org.id, fluxo?.matrix_size ?? 5);
  const situacao = situacaoApr(apr.status, fluxo?.expires_at);
  const voltar = `${base}/apr/${id}`;
  const nomes = new Map<string, string>(((pessoas ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const equipe = podeAprovar(org.role);
  const autor = apr.created_by === user?.id;
  const sigs = (assinaturas ?? []) as Assinante[];
  // Quem conduz o fluxo (o banco confere de novo): equipe, autor, Emissor ou Responsável da lista.
  const conduz = equipe || autor || sigs.some((x) => x.worker_id === org.workerId && ["emitente", "responsavel"].includes(x.role));
  const editavel = APR_EM_RASCUNHO.includes(apr.status) && (equipe || autor);
  const semAssinar = sigs.filter((x) => !x.signed_at).length;
  const riscosNaApr = new Set(lista.map((e) => e.risk_id).filter(Boolean));
  // "Trazer riscos do PGR": atividades do inventário e os riscos da atividade escolhida.
  const [{ data: atividades }, riscosPgr] = editavel
    ? await Promise.all([
        supabase.from("activities").select("id, name, processes(name, sectors(name))").eq("organization_id", org.id).order("name"),
        pgr && /^[0-9a-f-]{36}$/i.test(pgr) ? riscosDaAtividade(supabase, pgr) : Promise.resolve([] as RiscoPgr[]),
      ])
    : [{ data: [] }, [] as RiscoPgr[]];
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
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_STATUS_APR[situacao] ?? ""}`}>{STATUS_APR[situacao] ?? situacao}</span>
        {" "}· {dataBR(apr.planned_on)}
        {apr.sectors ? ` · ${apr.sectors.name}` : ""}
        {apr.location ? ` · ${apr.location}` : ""}
      </p>
      {apr.description && <p className="mt-2 text-sm">{apr.description}</p>}
      <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2 xl:grid-cols-3">
        <div><dt className="inline text-slate-400">Revisão vigente: </dt><dd className="inline">{apr.revision ? `R${apr.revision}` : "ainda não aprovada"}</dd></div>
        <div><dt className="inline text-slate-400">Início da vigência: </dt><dd className="inline">{apr.window_start ? dataHora(apr.window_start) : "não informada"}</dd></div>
        {fluxo?.expires_at && <div><dt className="inline text-slate-400">Válida até: </dt><dd className="inline">{dataHora(fluxo.expires_at)}</dd></div>}
        {fluxo?.started_at && <div><dt className="inline text-slate-400">Em execução desde: </dt><dd className="inline">{dataHora(fluxo.started_at)}</dd></div>}
        {apr.equipment_tag && <div><dt className="inline text-slate-400">Ativo: </dt><dd className="inline">{apr.equipment_tag}</dd></div>}
        {apr.simultaneous_activities && <div><dt className="inline text-slate-400">Atividades simultâneas: </dt><dd className="inline">{apr.simultaneous_activities}</dd></div>}
        {apr.interfaces && <div><dt className="inline text-slate-400">Interfaces: </dt><dd className="inline">{apr.interfaces}</dd></div>}
        <div className="col-span-full">
          <dt className="inline text-slate-400">Matriz de risco: </dt>
          <dd className="inline">
            {apr.matrix_version === "padrao_5x5_nao_validada"
              ? "padrão 5×5, não validada — os critérios requerem validação local pelo responsável técnico"
              : `${matriz.size}×${matriz.size} da empresa (${matriz.bands.map((b) => b.nome).join(", ")})`}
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
          <summary className="cursor-pointer font-medium text-emerald-800">Editar cabeçalho (vigência, ativo, executante…)</summary>
          <form action={salvarCabecalhoApr} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {hidden}
            <label className="sm:col-span-2">Tarefa<input name="titulo" required defaultValue={apr.title} className="input mt-1" /></label>
            <label>Data prevista<input name="data" type="date" defaultValue={apr.planned_on} className="input mt-1" /></label>
            <label>Local exato<input name="local" defaultValue={apr.location ?? ""} className="input mt-1" /></label>
            <label>Início da vigência<input name="janela_inicio" type="datetime-local" defaultValue={paraInput(apr.window_start)} className="input mt-1" /></label>
            <label>Ativo (TAG)<input name="ativo" defaultValue={apr.equipment_tag ?? ""} className="input mt-1" /></label>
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
                <NivelFaixa matriz={matriz} nivel={e.level} />
              </div>
              <p className="mt-1"><span className="text-slate-500">Perigo:</span> {e.hazard}</p>
              {e.harm && <p><span className="text-slate-500">Pode causar:</span> {e.harm}</p>}
              <p className="text-xs text-slate-500">
                Severidade {rotuloNota(matriz.severity_labels, e.severity)} · Probabilidade {rotuloNota(matriz.probability_labels, e.probability)}
                {e.risk_id && <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800">do PGR</span>}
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
                  <span className="text-slate-500">Risco residual:</span> <NivelFaixa matriz={matriz} nivel={e.residual_level} />
                  <span className="text-xs text-slate-500">
                    Severidade {rotuloNota(matriz.severity_labels, e.residual_severity)} · Probabilidade{" "}
                    {rotuloNota(matriz.probability_labels, e.residual_probability)}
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
                    <CamposEtapa e={e} pessoas={pessoas ?? []} matriz={matriz} />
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
              <CamposEtapa pessoas={pessoas ?? []} matriz={matriz} />
              <div>
                <button className="btn">Adicionar</button>
              </div>
            </form>
          </details>
        )}

        {editavel && (
          <details id="pgr" className="mt-3 scroll-mt-20 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm print:hidden" open={!!pgr}>
            <summary className="cursor-pointer font-medium text-emerald-800">Trazer riscos do PGR</summary>
            <p className="mt-2 text-slate-600">
              Escolha a atividade do inventário e marque os riscos que entram nesta APR. Cada um vira uma etapa que você pode editar;
              nada é copiado sem a sua marcação.
            </p>
            <form className="mt-2 flex flex-wrap items-end gap-2">
              <label className="min-w-64 flex-1">
                Atividade do PGR
                <select name="pgr" defaultValue={pgr ?? ""} className="input mt-1" required>
                  <option value="">— escolha —</option>
                  {((atividades ?? []) as unknown as { id: string; name: string; processes: { name: string; sectors: { name: string } | null } | null }[]).map((a) => (
                    <option key={a.id} value={a.id}>
                      {[a.processes?.sectors?.name, a.processes?.name, a.name].filter(Boolean).join(" › ")}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn-ghost">Ver riscos</button>
            </form>
            {pgr && (
              <form action={trazerRiscosPgr} className="mt-3 space-y-2">
                <input type="hidden" name="apr" value={apr.id} />
                <input type="hidden" name="voltar" value={voltar} />
                {riscosPgr.map((r) => (
                  <label key={r.id} className="flex gap-3 rounded-lg border border-slate-200 p-3 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50">
                    <input type="checkbox" name="risco" value={r.id} disabled={riscosNaApr.has(r.id)} className="mt-1 accent-emerald-700" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 font-medium">
                        {r.hazard} <NivelFaixa matriz={matriz} nivel={Math.min(r.severity, matriz.size) * Math.min(r.probability, matriz.size)} />
                        <span className="text-xs font-normal text-slate-500">{TIPOS_RISCO[r.risk_type] ?? r.risk_type}</span>
                        {riscosNaApr.has(r.id) && <span className="text-xs font-normal text-emerald-700">já está na APR</span>}
                      </span>
                      {r.possible_harm && <span className="block text-xs text-slate-600">Pode causar: {r.possible_harm}</span>}
                      <span className="block text-xs text-slate-600">Controles: {r.existing_controls || "não informados no PGR"}</span>
                      {r.epis.length > 0 && <span className="block text-xs text-slate-600">EPIs: {r.epis.join(", ")}</span>}
                    </span>
                  </label>
                ))}
                {!riscosPgr.length && <p className="text-slate-500">Esta atividade não tem riscos no PGR.</p>}
                {riscosPgr.length > 0 && <button className="btn">Trazer os marcados</button>}
                {matriz.size < 5 && (
                  <p className="text-xs text-slate-500">Notas acima de {matriz.size} vêm ajustadas para a matriz {matriz.size}×{matriz.size} da APR.</p>
                )}
              </form>
            )}
          </details>
        )}
      </section>

      <Participantes
        alvo={{ apr: apr.id }}
        assinaturas={(assinaturas ?? []) as Assinante[]}
        pessoas={pessoas ?? []}
        meuWorkerId={org.workerId}
        podeEditar={editavel}
        podeAssinar={!["encerrada", "cancelada", "expirada"].includes(situacao)}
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

      <section className="mt-6 space-y-3 print:hidden">
        <h2 className="font-semibold">Andamento da APR</h2>
        {situacao === "aguardando_aprovacao" && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Em revisão: o conteúdo está travado e a APR aguarda as assinaturas do Emissor e do Responsável pela atividade. Para
            ajustar algo, volte para rascunho.
          </p>
        )}
        {situacao === "aprovada" && (
          <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            Aprovada{fluxo?.expires_at ? `, válida até ${dataHora(fluxo.expires_at)}` : ""}. Para iniciar, toda a equipe da lista precisa
            ter assinado{semAssinar ? ` (faltam ${semAssinar})` : ""}.
          </p>
        )}
        {situacao === "em_execucao" && (
          <p className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
            Em execução desde {dataHora(fluxo?.started_at)}{fluxo?.expires_at ? `, válida até ${dataHora(fluxo.expires_at)}` : ""}. Ao terminar,
            encerre com a entrega da tarefa.
          </p>
        )}
        {situacao === "expirada" && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-900">
            Expirada{fluxo?.expires_at ? ` em ${dataHora(fluxo.expires_at)}` : ""}: a validade da APR venceu e ela não vale mais para executar
            a tarefa nem para liberar PT. Para continuar, crie uma nova versão (as assinaturas são refeitas).
          </p>
        )}
        {["encerrada", "cancelada"].includes(situacao) && (
          <p className={`rounded-md px-3 py-2 text-sm ${situacao === "cancelada" ? "bg-red-50 text-red-900" : "bg-slate-50 text-slate-700"}`}>
            {situacao === "cancelada" ? "Cancelada" : "Encerrada"}
            {fluxo?.ended_at ? ` em ${dataHora(fluxo.ended_at)}` : ""}
            {fluxo?.ended_by ? (fluxo.ended_by === user?.id ? " por você" : "") : ""}
            {fluxo?.end_reason ? `. Motivo: ${fluxo.end_reason}.` : "."} Quem fez cada passo fica no Histórico.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {conduz && ["rascunho", "reprovada", "aguardando_aprovacao"].includes(situacao) && (
            <Link href={`${voltar}/montar?passo=7`} className="btn">Assinar e finalizar</Link>
          )}
          {conduz && ["rascunho", "reprovada"].includes(situacao) && (
            <form action={enviarApr}>
              {hidden}
              <button className="btn-ghost">Enviar para revisão</button>
            </form>
          )}
          {conduz && situacao === "aguardando_aprovacao" && (
            <form action={voltarRascunhoApr}>
              {hidden}
              <button className="btn-ghost">Voltar para rascunho</button>
            </form>
          )}
          {conduz && situacao === "aprovada" && (
            <form action={iniciarApr}>
              {hidden}
              <button className="btn">Iniciar execução</button>
            </form>
          )}
          {(equipe || autor) && ["aprovada", "em_execucao", "expirada"].includes(situacao) && (
            <a href="#nova-revisao" className="btn-ghost">{situacao === "expirada" ? "Renovar (nova versão)" : "Nova versão"}</a>
          )}
          {(autor || equipe) && ["rascunho", "reprovada"].includes(situacao) && (
            <form action={excluirApr}>
              {hidden}
              <button className="text-sm text-red-600 hover:underline">Excluir APR</button>
            </form>
          )}
        </div>
      </section>

      {conduz && APR_VALIDA.includes(situacao) && (
        <details id="entrega" className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">Encerrar: entregar a tarefa</summary>
          <form action={entregarApr} className="mt-3 grid gap-3">
            {hidden}
            <p className="text-slate-600">Depois de encerrada, a APR não ganha nova versão. PT liberada ligada a ela precisa ser encerrada antes.</p>
            <label className="flex items-center gap-2"><input type="checkbox" name="local_seguro" className="accent-emerald-700" /> O local está em condição segura</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="area_limpa" className="accent-emerald-700" /> A área está limpa</label>
            <label>Recebido por *<input name="recebido_por" className="input mt-1" /></label>
            <div><button className="btn">Encerrar a APR</button></div>
          </form>
        </details>
      )}

      {conduz && ["rascunho", "reprovada", "aguardando_aprovacao", "aprovada", "em_execucao"].includes(situacao) && (
        <details id="cancelar" className="mt-4 rounded-xl border border-red-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-red-700">Cancelar esta APR</summary>
          <form action={cancelarApr} className="mt-3 grid gap-3">
            {hidden}
            <p className="text-slate-600">A APR cancelada fica guardada, com quem cancelou, quando e o motivo, e não volta a valer.</p>
            <label>Motivo do cancelamento *<input name="motivo" required minLength={3} className="input mt-1" /></label>
            <div><button className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700">Cancelar a APR</button></div>
          </form>
        </details>
      )}

      {(equipe || autor) && ["aprovada", "em_execucao", "expirada"].includes(situacao) && (
        <details id="nova-revisao" className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">{situacao === "expirada" ? "Renovar: criar nova versão desta APR" : "Criar nova versão desta APR"}</summary>
          <form action={novaRevisaoApr} className="mt-3 grid gap-3">
            {hidden}
            <p className="text-slate-600">
              A APR volta para rascunho e a aba Geral fica travada (é a mesma atividade). A versão R{apr.revision} continua guardada e legível,
              com as assinaturas dela. A equipe continua na lista, mas <strong>todos assinam de novo</strong>: a nova versão só finaliza com as
              assinaturas novas do Emissor e do Responsável. As avaliações voltam como “pendente” e a validade conta de novo a partir da
              nova finalização.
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
