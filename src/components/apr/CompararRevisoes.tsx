type Etapa = Record<string, string | number | null>;
export type Retrato = {
  cabecalho: Record<string, string | number | null>;
  etapas: Etapa[];
  assinaturas?: { nome: string; papel: string; assinada_em: string | null }[];
};

const ROTULO_CAB: Record<string, string> = {
  title: "Tarefa", description: "Descrição e limites", sector: "Setor", location: "Local", planned_on: "Data prevista",
  window_start: "Janela: início", window_end: "Janela: fim", equipment_tag: "Ativo", contractor: "Executante",
  front: "Frente (nº)", simultaneous_activities: "Atividades simultâneas", interfaces: "Interfaces", matrix_version: "Matriz",
};
const ROTULO_ETAPA: Record<string, string> = {
  step: "Etapa", hazard: "Perigo", harm: "Cenário", exposed: "Expostos", controls: "Controles existentes",
  additional_controls: "Controles adicionais", implement_owner: "Implementa", verify_owner: "Verifica",
  evidence_before_start: "Evidência antes de iniciar", level: "Risco antes", residual_level: "Risco residual",
  stop_condition: "Condição de parada",
};
const v = (x: string | number | null | undefined) => (x === null || x === undefined || x === "" ? "—" : String(x));

/** Compara duas revisões congeladas, lado a lado, com as mudanças destacadas. A etapa é ligada pelo id. */
export function CompararRevisoes({ de, para, nDe, nPara }: { de: Retrato; para: Retrato; nDe: number; nPara: number }) {
  const mudCab = Object.keys(ROTULO_CAB).filter((k) => v(de.cabecalho[k]) !== v(para.cabecalho[k]));
  const idsDe = new Map(de.etapas.map((e) => [String(e.id), e]));
  const idsPara = new Map(para.etapas.map((e) => [String(e.id), e]));
  const removidas = de.etapas.filter((e) => !idsPara.has(String(e.id)));
  return (
    <div className="space-y-3">
      <h3 className="font-semibold">Comparação R{nDe} → R{nPara}</h3>
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <p className="font-medium">Cabeçalho</p>
        {mudCab.length === 0 && <p className="text-slate-500">Sem mudanças.</p>}
        {mudCab.map((k) => (
          <div key={k} className="mt-1 grid gap-2 sm:grid-cols-2">
            <p className="rounded bg-red-50 px-2 py-1"><span className="text-slate-500">{ROTULO_CAB[k]} (R{nDe}):</span> {v(de.cabecalho[k])}</p>
            <p className="rounded bg-emerald-50 px-2 py-1"><span className="text-slate-500">{ROTULO_CAB[k]} (R{nPara}):</span> {v(para.cabecalho[k])}</p>
          </div>
        ))}
      </div>
      {para.etapas.map((e) => {
        const antes = idsDe.get(String(e.id));
        const campos = Object.keys(ROTULO_ETAPA).filter((k) => !antes || v(antes[k]) !== v(e[k]));
        return (
          <div key={String(e.id)} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <p className="font-medium">
              {String(e.position)}. {v(e.step)}{" "}
              <span className={`rounded-full px-2 py-0.5 text-xs ${antes ? (campos.length ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600") : "bg-emerald-100 text-emerald-800"}`}>
                {antes ? (campos.length ? "alterada" : "sem mudança") : "nova"}
              </span>
            </p>
            {campos.map((k) => (
              <div key={k} className="mt-1 grid gap-2 sm:grid-cols-2">
                <p className="rounded bg-red-50 px-2 py-1"><span className="text-slate-500">{ROTULO_ETAPA[k]} (R{nDe}):</span> {antes ? v(antes[k]) : "—"}</p>
                <p className="rounded bg-emerald-50 px-2 py-1"><span className="text-slate-500">{ROTULO_ETAPA[k]} (R{nPara}):</span> {v(e[k])}</p>
              </div>
            ))}
          </div>
        );
      })}
      {removidas.map((e) => (
        <div key={String(e.id)} className="rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="font-medium">Etapa removida na R{nPara}: {v(e.step)}</p>
          <p className="text-slate-600">Perigo: {v(e.hazard)} · Controles: {v(e.controls)}</p>
        </div>
      ))}
    </div>
  );
}
