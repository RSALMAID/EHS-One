/** Código GFIP de exposição (um só vínculo): 00 sem exposição, 02/03/04 aposentadoria aos 15/20/25 anos. */
export const GFIP: Record<string, string> = { nao: "00", "15": "02", "20": "03", "25": "04" };

export type Medicao = {
  group_id: string;
  agent: string;
  agent_type: string;
  method: string | null;
  measured_on: string;
  result: number;
  unit: string;
  evaluator: string | null;
};

/** Última medição de cada agente feita até o fim do período (ou a primeira, se todas forem posteriores). */
export function medicoesDoPeriodo(medicoes: Medicao[], grupo: string, fim: string) {
  const porAgente = new Map<string, Medicao>();
  const doGrupo = medicoes.filter((m) => m.group_id === grupo).sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  for (const m of doGrupo) {
    const atual = porAgente.get(m.agent);
    if (!atual || m.measured_on <= fim) porAgente.set(m.agent, m);
  }
  return [...porAgente.values()].sort((a, b) => a.agent.localeCompare(b.agent));
}
