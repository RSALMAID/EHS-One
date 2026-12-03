import { dataBR } from "@/lib/datas";
import type { Situacao } from "@/lib/contratadas";
import { ativarFuncionario, registrarIntegracao } from "@/app/app/contratadas/actions";

/** Funcionários da contratada com a liberação (verde) ou o bloqueio (vermelho) e o motivo. */
export function SituacaoFuncionarios({
  lista,
  contratada,
  voltar,
  equipe,
}: {
  lista: Situacao[];
  contratada: string;
  voltar: string;
  equipe: boolean;
}) {
  return (
    <ul className="mt-2 space-y-2">
      {lista.map((w) => (
        <li
          key={w.worker_id}
          className={`rounded-xl border bg-white p-3 text-sm shadow-sm ${w.liberado ? "border-emerald-200" : "border-red-200"}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-medium">
                {w.liberado ? "🟢" : "🔴"} {w.full_name}
              </p>
              <p className="text-xs text-slate-500">
                {w.job_role ?? "sem cargo"}
                {w.integration_on ? ` · integração em ${dataBR(w.integration_on)}` : ""}
              </p>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${w.liberado ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}
            >
              {w.liberado ? "Liberado" : "Bloqueado"}
            </span>
          </div>
          {!w.liberado && <p className="mt-1 text-xs text-red-700">{w.motivos.join(" · ")}</p>}
          <div className="mt-2 flex flex-wrap items-end gap-3 text-xs">
            {equipe && (
              <form action={registrarIntegracao} className="flex items-end gap-1">
                <input type="hidden" name="contratada" value={contratada} />
                <input type="hidden" name="trabalhador" value={w.worker_id} />
                <label>
                  Integração em
                  <input name="data" type="date" defaultValue={w.integration_on ?? ""} className="input mt-1 py-1 text-xs" />
                </label>
                <button className="btn-ghost py-1 text-xs">Salvar</button>
              </form>
            )}
            <form action={ativarFuncionario}>
              <input type="hidden" name="contratada" value={contratada} />
              <input type="hidden" name="trabalhador" value={w.worker_id} />
              <input type="hidden" name="voltar" value={voltar} />
              <input type="hidden" name="ativo" value={w.active ? "0" : "1"} />
              <button className="text-slate-600 underline">{w.active ? "Saiu da obra (desativar)" : "Voltou (reativar)"}</button>
            </form>
          </div>
        </li>
      ))}
      {!lista.length && <li className="text-sm text-slate-500">Nenhum funcionário cadastrado.</li>}
    </ul>
  );
}
