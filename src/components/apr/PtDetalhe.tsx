import Link from "next/link";
import { notFound } from "next/navigation";
import {
  cancelarPt, encerrarPt, liberarPt, novaVersaoPt, registrarMedicao, responderChecklist, retomarPt, suspenderPt,
} from "@/app/app/apr/actions";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Erro } from "@/components/Erro";
import {
  COR_STATUS_PT, dataHora, ENCERRAMENTO_PT, LIMITES_GAS, numeroApr, numeroPt, podeAprovar, PT_COM_GAS, situacaoPt, STATUS_APR,
  STATUS_PT, TIPOS_PT,
} from "@/lib/apr";
import { lerFluxoApr } from "@/lib/aprFluxo";
import { expirarPts, lerFluxoPt, medicoesGas } from "@/lib/ptFluxo";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { Participantes, type Assinante } from "./Participantes";

type Pt = {
  id: string;
  number: number;
  kind: string;
  location: string | null;
  description: string;
  valid_from: string;
  valid_until: string;
  status: string;
  requested_by: string | null;
  issued_by: string | null;
  issued_at: string | null;
  closed_at: string | null;
  closing_notes: string | null;
  version: number | null;
  previous_id: string | null;
  version_reason: string | null;
  sectors: { name: string } | null;
  aprs: { id: string; number: number; title: string; status: string } | null;
};

const paraInput = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T") : "";

type Versao = { id: string; number: number; version: number | null; previous_id: string | null; status: string; issued_at: string | null };

const RESPOSTAS = [
  ["sim", "Sim"],
  ["nao", "Não"],
  ["na", "N/A"],
];

/** Tela da PT, igual na Gestão (base "/app") e no Meu EHS (base "/meu"). */
export async function PtDetalhe({ id, base, erro }: { id: string; base: "/app" | "/meu"; erro?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const user = await usuarioLogado();
  // Marca PT vencida como Expirada e suspende a que perdeu a APR válida (SQL 0058; sem ele não faz nada).
  await expirarPts(supabase, org.id);
  const [{ data }, { data: checks }, { data: assinaturas }, { data: pessoas }] = await Promise.all([
    supabase
      .from("work_permits")
      .select(
        "id, number, kind, location, description, valid_from, valid_until, status, requested_by, issued_by, issued_at, closed_at, closing_notes, sectors(name), aprs(id, number, title, status)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("permit_checks").select("id, question, answer").eq("permit_id", id).order("position"),
    supabase.from("task_signatures").select("id, worker_id, role, signed_at").eq("permit_id", id).order("created_at"),
    supabase.rpc("worker_directory", { p_org: org.id }),
  ]);
  if (!data) notFound();
  // Colunas de versão (0046) lidas à parte: sem o SQL rodado, a tela abre igual e só não mostra versões.
  const { data: ver } = await supabase.from("work_permits").select("version, previous_id, version_reason").eq("id", id).maybeSingle();
  const pt = { ...(data as object), ...(ver ?? { version: 1, previous_id: null, version_reason: null }) } as unknown as Pt;
  // Versões: as anteriores (subindo pela ligação) e a mais nova, se houver.
  const anteriores: Versao[] = [];
  let anterior = pt.previous_id;
  while (anterior && anteriores.length < 20) {
    const { data: v } = await supabase
      .from("work_permits").select("id, number, version, previous_id, status, issued_at").eq("id", anterior).maybeSingle();
    if (!v) break;
    anteriores.push(v as Versao);
    anterior = v.previous_id;
  }
  const { data: proxima } = ver
    ? await supabase.from("work_permits").select("id, number, version").eq("previous_id", pt.id).maybeSingle()
    : { data: null };
  const versao = pt.version ?? 1;
  const tipo = TIPOS_PT[pt.kind];
  const voltar = `${base}/pt/${id}`;
  const equipe = podeAprovar(org.role);
  const ehMembro = !!org.workerId && (assinaturas ?? []).some((a) => a.worker_id === org.workerId);
  const comGas = PT_COM_GAS.includes(pt.kind);
  // Dados do SQL 0058 (suspensão, encerramento, medições), lidos à parte: sem ele a tela abre igual.
  const [fluxo, medicoes, fluxoApr] = await Promise.all([
    lerFluxoPt(supabase, pt.id),
    comGas ? medicoesGas(supabase, pt.id) : Promise.resolve([]),
    pt.aprs ? lerFluxoApr(supabase, [pt.aprs.id]) : Promise.resolve(new Map()),
  ]);
  const aprVence = pt.aprs ? (fluxoApr.get(pt.aprs.id)?.expires_at ?? null) : null;
  const situacao = situacaoPt(pt.status, pt.valid_until);
  const emAndamento = ["liberada", "suspensa"].includes(pt.status);
  const editavel = pt.status === "solicitada" && (equipe || pt.requested_by === user?.id);
  // Suspensa: o checklist é respondido de novo (pela equipe de gestão) antes de retomar.
  const checklistEditavel = editavel || (pt.status === "suspensa" && equipe);
  // Quem libera/retoma vem do banco (0049: proprietário, administrador EHS ou permissão "Emitir e liberar PT").
  // Sem o SQL rodado, a função não existe e o botão segue a regra antiga (equipe).
  const [podeLib, podePar] = await Promise.all([
    ["solicitada", "liberada", "suspensa"].includes(pt.status) ? supabase.rpc("can_issue_permit", { p_id: pt.id }) : null,
    pt.status === "liberada" ? supabase.rpc("pt_pode_parar", { p_id: pt.id }) : null,
  ]);
  const podeLiberar = podeLib ? (podeLib.error ? equipe : podeLib.data === true) : false;
  const podeSuspender = !!fluxo && pt.status === "liberada" && !!podePar && !podePar.error && podePar.data === true;
  const podeEncerrar = emAndamento && (equipe || podeLiberar || pt.issued_by === user?.id);
  const podeCancelar =
    ["solicitada", "liberada", "suspensa"].includes(pt.status) &&
    (equipe || podeLiberar || pt.issued_by === user?.id || (pt.status === "solicitada" && pt.requested_by === user?.id));
  const podeMedir = comGas && medicoes !== null && ["solicitada", "liberada", "suspensa"].includes(pt.status) && (equipe || ehMembro || pt.requested_by === user?.id);
  const ultima = medicoes?.[0];
  const minutos = ultima ? Math.round((Date.now() - new Date(ultima.measured_at).getTime()) / 60000) : null;
  const semVigia = pt.kind === "espaco_confinado" && !(assinaturas ?? []).some((a) => a.role === "vigia");
  const num = (v: number | null) => (v === null || v === undefined ? "—" : String(v).replace(".", ","));
  const hidden = (
    <>
      <input type="hidden" name="id" value={pt.id} />
      <input type="hidden" name="voltar" value={voltar} />
    </>
  );

  return (
    <div>
      <div className="flex items-center justify-between print:hidden">
        <Link href={`${base}/${base === "/meu" ? "apr" : "pt"}`} className="text-sm text-emerald-700 underline">
          ← Permissões
        </Link>
        <BotaoImprimir />
      </div>
      <h1 className="mt-3 text-xl font-bold">
        {numeroPt(pt.number)} · {tipo?.nome}
        {tipo?.nr ? <span className="ml-2 text-sm font-normal text-slate-500">{tipo.nr}</span> : null}
        {versao > 1 && <span className="ml-2 text-sm font-normal text-slate-500">versão {versao}</span>}
      </h1>
      {proxima && (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Esta é uma versão antiga. Versão atual:{" "}
          <Link href={`${base}/pt/${proxima.id}`} className="font-medium underline">
            {numeroPt(proxima.number)} (versão {proxima.version})
          </Link>
        </p>
      )}
      {versao > 1 && pt.version_reason && (
        <p className="mt-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
          Versão {versao}: {pt.version_reason}. As assinaturas da versão anterior não valem aqui: todos assinam de novo.
        </p>
      )}
      <p className={`mt-2 inline-block rounded px-2 py-0.5 text-sm font-medium ${COR_STATUS_PT[situacao] ?? "bg-slate-100 text-slate-700"}`}>
        {STATUS_PT[situacao] ?? situacao}
      </p>
      {pt.status === "suspensa" && (
        <p className="mt-2 rounded-md bg-orange-50 px-3 py-2 text-sm text-orange-900">
          Serviço parado{fluxo?.suspended_at ? ` desde ${dataHora(fluxo.suspended_at)}` : ""}
          {fluxo?.suspend_reason ? `: ${fluxo.suspend_reason}` : ""}. Para retomar, responda o checklist de novo
          {comGas ? ", registre nova medição de gás" : ""} e quem libera PT clica em “Retomar”.
        </p>
      )}
      <p className="mt-2 text-sm">{pt.description}</p>
      <p className="mt-1 text-sm text-slate-600">
        Válida de {dataHora(pt.valid_from)} até {dataHora(pt.valid_until)}
        {pt.sectors ? ` · ${pt.sectors.name}` : ""}
        {pt.location ? ` · ${pt.location}` : ""}
      </p>
      {pt.aprs ? (
        <p className="mt-1 text-sm">
          APR:{" "}
          <Link href={`${base}/apr/${pt.aprs.id}`} className="underline">
            {numeroApr(pt.aprs.number)} · {pt.aprs.title}
          </Link>
          <span className="text-slate-500">
            {" "}· {STATUS_APR[pt.aprs.status] ?? pt.aprs.status}
            {aprVence ? ` · válida até ${dataHora(aprVence)}` : ""}
          </span>
        </p>
      ) : (
        <p className="mt-1 text-sm text-red-700">Sem APR ligada: toda PT precisa de uma APR aprovada e válida para ser liberada.</p>
      )}
      {aprVence && pt.status === "solicitada" && new Date(pt.valid_until) > new Date(aprVence) && (
        <p className="mt-1 text-sm text-red-700">
          O fim desta PT passa da validade da APR ({dataHora(aprVence)}). Ajuste com “Criar nova versão” ou renove a APR.
        </p>
      )}
      {pt.issued_at && <p className="mt-1 text-sm text-slate-600">Liberada em {dataHora(pt.issued_at)}</p>}
      {pt.closed_at && (
        <p className="mt-1 text-sm text-slate-600">
          {STATUS_PT[pt.status]} em {dataHora(pt.closed_at)}
          {pt.closing_notes ? `: ${pt.closing_notes}` : ""}
        </p>
      )}
      {pt.status === "encerrada" && fluxo?.received_by && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
          <p className="font-medium">Encerramento</p>
          <p className="text-slate-600">Área recebida por: {fluxo.received_by}</p>
          <ul className="mt-1 text-slate-600">
            {ENCERRAMENTO_PT.map(([k, l]) => (
              <li key={k}>{fluxo.closing_checks?.[k] ? "✓" : "✗"} {l}</li>
            ))}
          </ul>
        </div>
      )}
      <Erro mensagem={erro} />

      <section className="mt-6">
        <h2 className="font-semibold">Checklist de liberação</h2>
        {pt.status === "suspensa" && <p className="text-xs text-orange-800">PT suspensa: responda o checklist de novo antes de retomar.</p>}
        <form action={responderChecklist} className="mt-2">
          <input type="hidden" name="voltar" value={voltar} />
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
            {(checks ?? []).map((c) => (
              <li key={c.id} className="px-4 py-2">
                <p>{c.question}</p>
                {checklistEditavel ? (
                  <div className="mt-1 flex gap-4">
                    {RESPOSTAS.map(([v, l]) => (
                      <label key={v} className="flex items-center gap-1">
                        <input type="radio" name={`r_${c.id}`} value={v} defaultChecked={c.answer === v} /> {l}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className={`text-xs ${c.answer === "nao" ? "text-red-700" : "text-slate-500"}`}>
                    {RESPOSTAS.find(([v]) => v === c.answer)?.[1] ?? "sem resposta"}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {checklistEditavel && <button className="btn-ghost mt-2 print:hidden">Salvar respostas</button>}
        </form>
      </section>

      {comGas && (
        <section className="mt-6">
          <h2 className="font-semibold">Medição de gás</h2>
          <p className="text-xs text-slate-600">
            Obrigatória para liberar ou retomar: a última medição precisa ter no máximo 60 minutos e estar dentro dos limites
            ({LIMITES_GAS}). Limites padrão do sistema: o responsável técnico da empresa deve confirmá-los.
          </p>
          {medicoes === null ? (
            <p className="mt-2 text-sm text-amber-800">A medição de gás precisa do SQL 0058 rodado no banco.</p>
          ) : (
            <>
              {ultima && (
                <p className={`mt-2 text-sm ${ultima.within_limits && (minutos ?? 99) <= 60 ? "text-emerald-800" : "text-red-700"}`}>
                  Última medição há {minutos} min: {ultima.within_limits ? "dentro dos limites" : "FORA dos limites"}
                  {(minutos ?? 0) > 60 ? " (vencida, meça de novo)" : ""}.
                </p>
              )}
              {medicoes.length > 0 && (
                <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                      <tr><th className="px-3 py-2">Hora</th><th className="px-3 py-2">O₂ %</th><th className="px-3 py-2">LIE %</th><th className="px-3 py-2">H₂S ppm</th><th className="px-3 py-2">CO ppm</th><th className="px-3 py-2">Instrumento</th><th className="px-3 py-2">Resultado</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {medicoes.map((m) => (
                        <tr key={m.id}>
                          <td className="px-3 py-2">{dataHora(m.measured_at)}</td>
                          <td className="px-3 py-2">{num(m.o2)}</td>
                          <td className="px-3 py-2">{num(m.lel)}</td>
                          <td className="px-3 py-2">{num(m.h2s)}</td>
                          <td className="px-3 py-2">{num(m.co)}</td>
                          <td className="px-3 py-2">{m.instrument ?? "—"}</td>
                          <td className={`px-3 py-2 font-medium ${m.within_limits ? "text-emerald-700" : "text-red-700"}`}>{m.within_limits ? "OK" : "Fora"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {!medicoes.length && <p className="mt-2 text-sm text-slate-500">Nenhuma medição registrada.</p>}
              {podeMedir && (
                <form action={registrarMedicao} className="mt-2 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-6 print:hidden">
                  {hidden}
                  <label>O₂ (%) *<input name="o2" required inputMode="decimal" className="input mt-1" placeholder="20,9" /></label>
                  <label>LIE (%) *<input name="lel" required inputMode="decimal" className="input mt-1" placeholder="0" /></label>
                  <label>H₂S (ppm)<input name="h2s" inputMode="decimal" className="input mt-1" /></label>
                  <label>CO (ppm)<input name="co" inputMode="decimal" className="input mt-1" /></label>
                  <label>Instrumento<input name="instrumento" className="input mt-1" placeholder="Ex.: detector nº série" /></label>
                  <div className="flex items-end"><button className="btn">Registrar medição</button></div>
                  <p className="col-span-full text-xs text-slate-500">A hora e quem mediu são gravados pelo sistema.</p>
                </form>
              )}
            </>
          )}
        </section>
      )}
      {semVigia && ["solicitada", "suspensa"].includes(pt.status) && (
        <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Espaço confinado: inclua um <strong>Vigia</strong> na equipe. Sem ele a PT não é liberada.
        </p>
      )}

      <Participantes
        alvo={{ pt: pt.id }}
        assinaturas={(assinaturas ?? []) as Assinante[]}
        pessoas={pessoas ?? []}
        meuWorkerId={org.workerId}
        podeEditar={editavel}
        podeAssinar={["solicitada", "liberada", "suspensa"].includes(pt.status)}
        voltar={voltar}
        equipe={equipe && base === "/app"}
        papeis={["executante", "responsavel", "vigia", "emitente"]}
      />

      {(podeLiberar || podeSuspender || podeEncerrar || podeCancelar) && (
        <section className="mt-6 grid gap-3 print:hidden">
          <div className="flex flex-wrap items-start gap-3">
            {pt.status === "solicitada" && podeLiberar && (
              <form action={liberarPt}>
                {hidden}
                <button className="btn">Liberar PT</button>
              </form>
            )}
            {pt.status === "suspensa" && podeLiberar && fluxo && (
              <form action={retomarPt}>
                {hidden}
                <button className="btn">Retomar PT</button>
              </form>
            )}
          </div>
          {podeSuspender && (
            <details className="rounded-xl border border-orange-200 bg-white p-3 text-sm shadow-sm">
              <summary className="cursor-pointer font-medium text-orange-800">Suspender (parar o serviço)</summary>
              <form action={suspenderPt} className="mt-2 flex flex-wrap items-end gap-2">
                {hidden}
                <label className="grow">Motivo *<input name="motivo" required minLength={3} className="input mt-1" placeholder="Ex.: chuva forte, alarme de gás, mudança na condição" /></label>
                <button className="btn">Suspender</button>
                <p className="w-full text-xs text-slate-500">Qualquer pessoa da equipe pode parar o serviço. O checklist volta sem respostas e precisa ser refeito para retomar.</p>
              </form>
            </details>
          )}
          {podeEncerrar && (
            <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
              <summary className="cursor-pointer font-medium text-emerald-800">Encerrar (serviço concluído)</summary>
              <form action={encerrarPt} className="mt-2 grid gap-2">
                {hidden}
                {ENCERRAMENTO_PT.map(([k, l]) => (
                  <label key={k} className="flex items-start gap-2">
                    <input type="checkbox" name={`enc_${k}`} required className="mt-1" /> {l}
                  </label>
                ))}
                <div className="grid gap-2 sm:grid-cols-2">
                  <label>Quem recebeu a área *<input name="recebido" required className="input mt-1" placeholder="Nome e função de quem recebeu" /></label>
                  <label>Observações<input name="notas" className="input mt-1" /></label>
                </div>
                <div><button className="btn">Encerrar PT</button></div>
              </form>
            </details>
          )}
          {podeCancelar && (
            <details className="text-sm">
              <summary className="cursor-pointer text-red-600">Cancelar PT</summary>
              <form action={cancelarPt} className="mt-2 flex flex-wrap items-end gap-2">
                {hidden}
                <label className="grow">Motivo *<input name="motivo" required minLength={3} className="input mt-1" /></label>
                <button className="btn-ghost text-red-700">Confirmar cancelamento</button>
              </form>
            </details>
          )}
        </section>
      )}
      {pt.status === "solicitada" && equipe && !podeLiberar && (
        <p className="mt-3 text-xs text-slate-600 print:hidden">
          Quem libera a PT: proprietário, administrador EHS ou quem tem a permissão “Emitir e liberar PT”
          (o administrador concede em Administração › Permissões).
        </p>
      )}

      {ver && !proxima && ["liberada", "suspensa", "encerrada", "expirada"].includes(pt.status) && (equipe || pt.requested_by === user?.id) && (
        <details id="nova-versao" className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">Criar nova versão desta PT</summary>
          <form action={novaVersaoPt} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {hidden}
            <p className="col-span-full text-slate-600">
              A nova versão é uma PT nova, ligada a esta. Ela começa solicitada, com o checklist sem respostas e a mesma equipe
              <strong> sem assinaturas</strong>: todos assinam de novo e a equipe de segurança libera de novo. Esta versão fica
              guardada com as assinaturas dela{emAndamento ? " e é encerrada como substituída" : ""}.
            </p>
            <label className="sm:col-span-2">Motivo *<input name="motivo" required className="input mt-1" placeholder="Ex.: troca de turno, mudança de equipe" /></label>
            <label>Início *<input name="inicio" type="datetime-local" required defaultValue={paraInput(pt.valid_from)} className="input mt-1" /></label>
            <label>Fim *<input name="fim" type="datetime-local" required defaultValue={paraInput(pt.valid_until)} className="input mt-1" /></label>
            <div className="col-span-full"><button className="btn">Criar nova versão</button></div>
          </form>
        </details>
      )}

      {anteriores.length > 0 && (
        <section className="mt-6 text-sm">
          <h2 className="font-semibold">Versões anteriores</h2>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
            {anteriores.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <Link href={`${base}/pt/${v.id}`} className="text-emerald-700 underline">
                  {numeroPt(v.number)} · versão {v.version ?? 1}
                </Link>
                <span className="text-slate-500">
                  {STATUS_PT[v.status]}{v.issued_at ? ` · liberada em ${dataHora(v.issued_at)}` : ""} · assinaturas guardadas nela
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
