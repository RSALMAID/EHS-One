import { MatrizRisco } from "@/components/MatrizRisco";
import { type Matriz, matrizPadrao } from "@/lib/matriz";

type Pessoa = { id: string; full_name: string };
type Etapa = {
  step: string;
  hazard: string;
  harm: string | null;
  severity: number;
  probability: number;
  controls: string;
  exposed: string | null;
  additional_controls: string | null;
  implement_owner_id: string | null;
  verify_owner_id: string | null;
  evidence_before_start: string | null;
  residual_severity: number | null;
  residual_probability: number | null;
  stop_condition: string | null;
};


/** Campos de uma etapa da APR, iguais para adicionar e editar. */
export function CamposEtapa({ e, pessoas, matriz }: { e?: Etapa; pessoas: Pessoa[]; matriz?: Matriz }) {
  const m = matriz ?? matrizPadrao(5);
  const NOTAS = Array.from({ length: m.size }, (_, i) => i + 1);
  const SEVERIDADE = ["", ...m.severity_labels.map((l, i) => `${i + 1} · ${l}`)];
  const PROBABILIDADE = ["", ...m.probability_labels.map((l, i) => `${i + 1} · ${l}`)];
  return (
    <>
      <label>
        Etapa da tarefa *
        <input name="etapa" required defaultValue={e?.step} className="input mt-1" placeholder="Ex.: subir na escada" />
      </label>
      <label>
        Perigo ou condição observável *
        <input name="perigo" required defaultValue={e?.hazard} className="input mt-1" placeholder="Ex.: queda de altura" />
      </label>
      <label>
        Cenário e consequência plausível
        <input name="dano" defaultValue={e?.harm ?? ""} className="input mt-1" placeholder="Ex.: queda do telhado com fratura" />
      </label>
      <label>
        Pessoas ou funções expostas (obrigatório para aprovar)
        <input name="expostos" defaultValue={e?.exposed ?? ""} className="input mt-1" placeholder="Ex.: telhadista e ajudante" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Severidade (antes dos controles) *
          <select name="severidade" required defaultValue={e?.severity ?? ""} className="input mt-1">
            <option value="">—</option>
            {NOTAS.map((n) => <option key={n} value={n}>{SEVERIDADE[n]}</option>)}
          </select>
        </label>
        <label>
          Probabilidade (antes) *
          <select name="probabilidade" required defaultValue={e?.probability ?? ""} className="input mt-1">
            <option value="">—</option>
            {NOTAS.map((n) => <option key={n} value={n}>{PROBABILIDADE[n]}</option>)}
          </select>
        </label>
      </div>
      <details className="text-xs text-slate-600">
        <summary className="cursor-pointer">Ver a matriz de risco ({m.size}×{m.size}{m.configurada ? " da empresa" : ", padrão: requer validação local"})</summary>
        <div className="mt-2"><MatrizRisco matriz={m} /></div>
      </details>
      <label>
        Controles existentes *
        <textarea name="controles" required rows={2} defaultValue={e?.controls} className="input mt-1" placeholder="Ex.: escada travada, cinto preso, ajudante segurando" />
      </label>
      <label>
        Controles adicionais
        <textarea name="adicionais" rows={2} defaultValue={e?.additional_controls ?? ""} className="input mt-1" />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          Quem implementa o controle adicional
          <select name="implementa" defaultValue={e?.implement_owner_id ?? ""} className="input mt-1">
            <option value="">—</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </label>
        <label>
          Quem verifica
          <select name="verifica" defaultValue={e?.verify_owner_id ?? ""} className="input mt-1">
            <option value="">—</option>
            {pessoas.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </label>
      </div>
      <label>
        Evidência necessária antes de iniciar
        <input name="evidencia" defaultValue={e?.evidence_before_start ?? ""} className="input mt-1" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label>
          Severidade residual (depois dos controles)
          <select name="severidade_residual" defaultValue={e?.residual_severity ?? ""} className="input mt-1">
            <option value="">—</option>
            {NOTAS.map((n) => <option key={n} value={n}>{SEVERIDADE[n]}</option>)}
          </select>
        </label>
        <label>
          Probabilidade residual
          <select name="probabilidade_residual" defaultValue={e?.residual_probability ?? ""} className="input mt-1">
            <option value="">—</option>
            {NOTAS.map((n) => <option key={n} value={n}>{PROBABILIDADE[n]}</option>)}
          </select>
        </label>
      </div>
      <label>
        Condição que exige parar e reavaliar <span className="text-xs text-amber-800">(conteúdo requer validação local)</span>
        <input name="parada" defaultValue={e?.stop_condition ?? ""} className="input mt-1" />
      </label>
    </>
  );
}
