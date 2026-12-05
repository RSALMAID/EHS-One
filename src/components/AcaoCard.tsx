import { dataBR } from "@/lib/datas";
import { numero, ORIGENS, prazo, STATUS_ACAO } from "@/lib/acoes";
import {
  adicionarEvidencia, avaliarEficacia, cancelarAcao, devolverAcao, enviarParaValidacao, iniciarAcao, reabrirAcao, removerEvidencia,
  reprogramarAcao, validarAcao,
} from "@/app/app/acoes/actions";
import type { FluxoAcao, MudancaPrazo } from "@/lib/acaoFluxo";

export type AcaoLinha = {
  id: string;
  number: number;
  origin: string;
  problem: string;
  action: string;
  due_date: string | null;
  status: string;
  evidence_required: string | null;
  efficacy_result: string | null;
  efficacy_notes: string | null;
  workers: { full_name: string } | null;
  action_plans?: { id: string; number: number; title: string } | null;
};
export type Evidencia = { id: string; action_id: string; note: string | null; file_name: string | null; url?: string | null; created_at: string };

export const CAMPOS_ACAO =
  "id, number, origin, problem, action, due_date, status, evidence_required, efficacy_result, efficacy_notes, workers(full_name)";

export function AcaoCard({
  a, evidencias, voltar, plano, fx, prazos = [], podeReabrir,
}: {
  a: AcaoLinha; evidencias: Evidencia[]; voltar: string; plano?: boolean;
  /** Dados do fluxo (SQL 0060); undefined = SQL ainda não rodado. */
  fx?: FluxoAcao; prazos?: MudancaPrazo[]; podeReabrir?: boolean;
}) {
  const s = prazo(a.due_date, a.status);
  const aberta = !["concluida", "cancelada"].includes(a.status);
  const id = (
    <>
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="voltar" value={voltar} />
    </>
  );
  return (
    <li className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-slate-500">
            {numero(a.number)} · {ORIGENS[a.origin] ?? a.origin}
            {plano && a.action_plans && (
              <>
                {" · "}
                <a href={`/app/acoes/plano/${a.action_plans.id}`} className="underline">
                  Plano {numero(a.action_plans.number)} {a.action_plans.title}
                </a>
              </>
            )}
          </p>
          <p className="mt-1 font-medium">{a.action}</p>
          <p className="text-slate-600">{a.problem}</p>
          <p className="mt-1 text-xs text-slate-500">
            {a.workers?.full_name ?? "Sem responsável"} · {a.due_date ? `prazo ${dataBR(a.due_date)}` : "sem prazo"}
            {a.evidence_required ? ` · evidência pedida: ${a.evidence_required}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-xs text-slate-600">
            <span className={`h-2.5 w-2.5 rounded-full ${s.cor}`} /> {s.texto}
          </span>
          <span className="text-xs font-medium text-slate-700">{STATUS_ACAO[a.status] ?? a.status}</span>
        </div>
      </div>

      {fx?.return_reason && aberta && <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Devolvida: {fx.return_reason}</p>}
      {fx?.cancel_reason && a.status === "cancelada" && <p className="mt-2 text-xs text-slate-600">Cancelada: {fx.cancel_reason}</p>}
      {fx?.reopen_reason && aberta && <p className="mt-2 text-xs text-sky-800">Reaberta: {fx.reopen_reason}</p>}
      {fx && fx.due_changes > 0 && (
        <details className="mt-2 text-xs text-slate-600">
          <summary className="cursor-pointer">
            Prazo reprogramado {fx.due_changes} vez(es){fx.due_original ? ` · prazo original ${dataBR(fx.due_original)}` : ""}
          </summary>
          <ul className="mt-1 list-disc pl-5">
            {prazos.map((m, i) => (
              <li key={i}>
                {m.old_due ? dataBR(m.old_due) : "sem prazo"} → {dataBR(m.new_due)}: {m.reason}
              </li>
            ))}
          </ul>
        </details>
      )}

      {aberta && (
        <div className="mt-3 flex flex-wrap items-start gap-2 text-xs">
          {a.status === "aberta" && (
            <form action={iniciarAcao}>{id}<button className="btn-ghost px-2 py-1 text-xs">Iniciar</button></form>
          )}
          {["aberta", "em_andamento"].includes(a.status) && (
            <form action={enviarParaValidacao}>{id}<button className="btn-ghost px-2 py-1 text-xs">Enviar para validação</button></form>
          )}
          <form action={validarAcao}>{id}<button className="btn px-2 py-1 text-xs">Validar e concluir</button></form>
          {a.status === "aguardando_validacao" && (
            <details>
              <summary className="cursor-pointer rounded border border-amber-300 px-2 py-1 text-amber-800">Devolver</summary>
              <form action={devolverAcao} className="mt-1 flex gap-1">
                {id}
                <input name="motivo" required minLength={3} className="input py-1 text-xs" placeholder="O que falta" />
                <button className="btn-ghost px-2 py-1 text-xs">Devolver</button>
              </form>
            </details>
          )}
          {fx && (
            <details>
              <summary className="cursor-pointer rounded border border-slate-300 px-2 py-1">Reprogramar prazo</summary>
              <form action={reprogramarAcao} className="mt-1 flex flex-wrap gap-1">
                {id}
                <input name="prazo" type="date" required className="input py-1 text-xs" />
                <input name="motivo" required minLength={3} className="input py-1 text-xs" placeholder="Motivo" />
                <button className="btn-ghost px-2 py-1 text-xs">Salvar</button>
              </form>
            </details>
          )}
          <details>
            <summary className="cursor-pointer px-2 py-1 text-red-600">Cancelar</summary>
            <form action={cancelarAcao} className="mt-1 flex gap-1">
              {id}
              <input name="motivo" required minLength={3} className="input py-1 text-xs" placeholder="Motivo" />
              <button className="btn-ghost px-2 py-1 text-xs text-red-700">Confirmar</button>
            </form>
          </details>
        </div>
      )}
      {!aberta && podeReabrir && fx && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-slate-600">Reabrir</summary>
          <form action={reabrirAcao} className="mt-1 flex gap-1">
            {id}
            <input name="motivo" required minLength={3} className="input py-1 text-xs" placeholder="Motivo da reabertura" />
            <button className="btn-ghost px-2 py-1 text-xs">Reabrir</button>
          </form>
        </details>
      )}

      <details className="mt-3" open={a.status === "aguardando_validacao"}>
        <summary className="cursor-pointer text-xs text-emerald-700">
          Evidências ({evidencias.length}){a.status === "concluida" ? " e eficácia" : ""}
        </summary>
        <ul className="mt-2 space-y-1">
          {evidencias.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-2 rounded bg-slate-50 px-2 py-1 text-xs">
              <span>
                {new Date(e.created_at).toLocaleDateString("pt-BR")} · {e.note}
                {e.url && (
                  <a href={e.url} target="_blank" rel="noreferrer" className="ml-1 text-emerald-700 underline">
                    {e.file_name ?? "arquivo"}
                  </a>
                )}
              </span>
              {aberta && (
                <form action={removerEvidencia}>
                  <input type="hidden" name="id" value={e.id} />
                  <input type="hidden" name="voltar" value={voltar} />
                  <button className="text-red-600 hover:underline">remover</button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {aberta && <p className="mt-2 text-xs text-slate-500">Toda ação precisa de evidência (foto ou texto) para ser concluída.</p>}
        {aberta && <form action={adicionarEvidencia} className="mt-2 grid gap-2 sm:grid-cols-[2fr_1fr_auto]">
          <input type="hidden" name="id" value={a.id} />
          <input type="hidden" name="voltar" value={voltar} />
          <input name="nota" className="input py-1 text-xs" placeholder="O que foi feito" />
          <input name="arquivo" type="file" accept="image/*,application/pdf" className="text-xs" />
          <button className="btn-ghost px-2 py-1 text-xs">Anexar</button>
        </form>}
        {a.status === "concluida" && !a.efficacy_result && (
          <form action={avaliarEficacia} className="mt-3 grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-[auto_2fr_auto] sm:items-center">
            {fx?.efficacy_due && (
              <p className="text-xs text-slate-600 sm:col-span-3">Verificar a eficácia até {dataBR(fx.efficacy_due)}.</p>
            )}
            <input type="hidden" name="id" value={a.id} />
            <input type="hidden" name="voltar" value={voltar} />
            <select name="resultado" defaultValue={a.efficacy_result ?? "eficaz"} className="input py-1 text-xs">
              <option value="eficaz">Eficaz</option>
              <option value="nao_eficaz">Não eficaz</option>
            </select>
            <input name="obs" required defaultValue={a.efficacy_notes ?? ""} className="input py-1 text-xs" placeholder="Como verificou a eficácia" />
            <button className="btn-ghost px-2 py-1 text-xs">Registrar eficácia</button>
            {fx && (
              <div className="grid gap-2 sm:col-span-3 sm:grid-cols-[2fr_auto]">
                <input name="nova_acao" className="input py-1 text-xs" placeholder="Se não eficaz: nova ação (obrigatória)" />
                <input name="nova_prazo" type="date" className="input py-1 text-xs" title="Prazo da nova ação" />
              </div>
            )}
          </form>
        )}
        {a.efficacy_result && (
          <p className={`mt-1 text-xs ${a.efficacy_result === "eficaz" ? "text-emerald-700" : "text-red-700"}`}>
            Eficácia: {a.efficacy_result === "eficaz" ? "eficaz" : "não eficaz"}
            {a.efficacy_notes ? ` · ${a.efficacy_notes}` : ""}
          </p>
        )}
      </details>
    </li>
  );
}
