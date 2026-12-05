import { hoje, MOTIVOS_DEVOLUCAO } from "@/lib/epi";
import { devolverEntrega } from "./actions";

/** Botão "Devolver" que abre um pequeno formulário (data, motivo, volta ao estoque). */
export function DevolverEntrega({ id, voltar }: { id: string; voltar: string }) {
  return (
    <details className="ml-1 inline-block align-top print:hidden">
      <summary className="cursor-pointer text-xs text-emerald-700 underline">Devolver</summary>
      <form action={devolverEntrega} className="mt-2 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:w-72">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="voltar" value={voltar} />
        <label>
          Data
          <input type="date" name="data" defaultValue={hoje()} className="input mt-1 py-1" />
        </label>
        <label>
          Motivo
          <select name="motivo" required defaultValue="" className="input mt-1 py-1">
            <option value="" disabled>Escolha</option>
            {Object.entries(MOTIVOS_DEVOLUCAO).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="estoque" /> Volta ao estoque (não vale para perda ou dano)
        </label>
        <button className="btn py-1 text-xs">Registrar devolução</button>
      </form>
    </details>
  );
}
