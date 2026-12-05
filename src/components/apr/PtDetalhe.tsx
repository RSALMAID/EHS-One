import Link from "next/link";
import { notFound } from "next/navigation";
import { encerrarPt, liberarPt, novaVersaoPt, responderChecklist } from "@/app/app/apr/actions";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Erro } from "@/components/Erro";
import { dataHora, numeroApr, numeroPt, podeAprovar, STATUS_PT, TIPOS_PT } from "@/lib/apr";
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
  issued_at: string | null;
  closed_at: string | null;
  closing_notes: string | null;
  version: number | null;
  previous_id: string | null;
  version_reason: string | null;
  sectors: { name: string } | null;
  aprs: { id: string; number: number; title: string } | null;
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
  const [{ data }, { data: checks }, { data: assinaturas }, { data: pessoas }] = await Promise.all([
    supabase
      .from("work_permits")
      .select(
        "id, number, kind, location, description, valid_from, valid_until, status, requested_by, issued_at, closed_at, closing_notes, sectors(name), aprs(id, number, title)",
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
  const editavel = pt.status === "solicitada" && (equipe || pt.requested_by === user?.id);
  // Quem libera vem do banco (0049: proprietário, administrador EHS ou permissão "Emitir e liberar PT").
  // Sem o SQL rodado, a função não existe e o botão segue a regra antiga (equipe).
  const podeLib = pt.status === "solicitada" ? await supabase.rpc("can_issue_permit", { p_id: pt.id }) : null;
  const podeLiberar = podeLib ? (podeLib.error ? equipe : podeLib.data === true) : false;
  const vencida = pt.status === "liberada" && new Date(pt.valid_until) < new Date();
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
      <p className={`mt-2 inline-block rounded px-2 py-0.5 text-sm font-medium ${
        pt.status === "liberada" && !vencida ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-700"
      }`}>
        {vencida ? "Liberada, mas o prazo venceu" : STATUS_PT[pt.status]}
      </p>
      <p className="mt-2 text-sm">{pt.description}</p>
      <p className="mt-1 text-sm text-slate-600">
        Válida de {dataHora(pt.valid_from)} até {dataHora(pt.valid_until)}
        {pt.sectors ? ` · ${pt.sectors.name}` : ""}
        {pt.location ? ` · ${pt.location}` : ""}
      </p>
      {pt.aprs && (
        <p className="mt-1 text-sm">
          APR:{" "}
          <Link href={`${base}/apr/${pt.aprs.id}`} className="underline">
            {numeroApr(pt.aprs.number)} · {pt.aprs.title}
          </Link>
        </p>
      )}
      {pt.issued_at && <p className="mt-1 text-sm text-slate-600">Liberada em {dataHora(pt.issued_at)}</p>}
      {pt.closed_at && (
        <p className="mt-1 text-sm text-slate-600">
          {STATUS_PT[pt.status]} em {dataHora(pt.closed_at)}
          {pt.closing_notes ? `: ${pt.closing_notes}` : ""}
        </p>
      )}
      <Erro mensagem={erro} />

      <section className="mt-6">
        <h2 className="font-semibold">Checklist de liberação</h2>
        <form action={responderChecklist} className="mt-2">
          <input type="hidden" name="voltar" value={voltar} />
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
            {(checks ?? []).map((c) => (
              <li key={c.id} className="px-4 py-2">
                <p>{c.question}</p>
                {editavel ? (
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
          {editavel && <button className="btn-ghost mt-2 print:hidden">Salvar respostas</button>}
        </form>
      </section>

      <Participantes
        alvo={{ pt: pt.id }}
        assinaturas={(assinaturas ?? []) as Assinante[]}
        pessoas={pessoas ?? []}
        meuWorkerId={org.workerId}
        podeEditar={editavel}
        podeAssinar={["solicitada", "liberada"].includes(pt.status)}
        voltar={voltar}
        equipe={equipe && base === "/app"}
        papeis={["executante", "responsavel", "vigia", "emitente"]}
      />

      {(equipe || podeLiberar) && ["solicitada", "liberada"].includes(pt.status) && (
        <section className="mt-6 flex flex-wrap items-start gap-3 print:hidden">
          {pt.status === "solicitada" && podeLiberar && (
            <form action={liberarPt}>
              {hidden}
              <button className="btn">Liberar PT</button>
            </form>
          )}
          <form action={encerrarPt} className="flex flex-wrap gap-2">
            {hidden}
            <input name="notas" className="input w-64" placeholder={pt.status === "liberada" ? "Observações do encerramento" : "Motivo do cancelamento"} />
            {pt.status === "liberada" && <button className="btn-ghost">Encerrar (serviço concluído)</button>}
            <button name="cancelar" value="1" className="text-sm text-red-600 hover:underline">Cancelar PT</button>
          </form>
        </section>
      )}
      {pt.status === "solicitada" && equipe && !podeLiberar && (
        <p className="mt-3 text-xs text-slate-600 print:hidden">
          Quem libera a PT: proprietário, administrador EHS ou quem tem a permissão “Emitir e liberar PT”
          (o administrador concede em Administração › Permissões).
        </p>
      )}

      {ver && !proxima && ["liberada", "encerrada"].includes(pt.status) && (equipe || pt.requested_by === user?.id) && (
        <details id="nova-versao" className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">Criar nova versão desta PT</summary>
          <form action={novaVersaoPt} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {hidden}
            <p className="col-span-full text-slate-600">
              A nova versão é uma PT nova, ligada a esta. Ela começa solicitada, com o checklist sem respostas e a mesma equipe
              <strong> sem assinaturas</strong>: todos assinam de novo e a equipe de segurança libera de novo. Esta versão fica
              guardada com as assinaturas dela{pt.status === "liberada" ? " e é encerrada como substituída" : ""}.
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
