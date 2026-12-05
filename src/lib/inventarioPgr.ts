import type { SupabaseClient } from "@supabase/supabase-js";
import { STATUS_ACAO } from "@/lib/acoes";
import { AVISO_PGR, extrasDosRiscos, faixaDe, lerMatriz, type Matriz, SITUACAO_RISCO, textoFaixas } from "@/lib/matriz";
import { TIPOS_RISCO } from "@/lib/risco";
import type { Celula } from "@/lib/xlsx";

/** Uma linha do inventário: mesmo formato da cópia guardada nas revisões (SQL 0055). */
export type LinhaInventario = {
  id: string;
  unidade: string;
  setor: string;
  processo: string;
  atividade: string;
  tipo: string;
  perigo: string;
  fonte: string | null;
  dano: string | null;
  expostos: number | null;
  funcoes: string[];
  severidade: number;
  probabilidade: number;
  nivel: number;
  matriz: number;
  controles_existentes: string | null;
  controles_adicionais: string | null;
  severidade_residual: number | null;
  probabilidade_residual: number | null;
  situacao: string;
  validado_em: string | null;
  acoes: { numero: number; acao: string; situacao: string; prazo: string | null }[];
};
export type Inventario = { matriz: Matriz; riscos: LinhaInventario[] };

type RiscoBanco = {
  id: string;
  risk_type: string;
  hazard: string;
  source: string | null;
  possible_harm: string | null;
  exposed_count: number | null;
  severity: number;
  probability: number;
  level: number;
  existing_controls: string | null;
  residual_severity: number | null;
  residual_probability: number | null;
  validated_at: string | null;
  activities: { name: string; processes: { name: string; sectors: { name: string; units: { name: string } } } };
};

/** Inventário como está agora no banco. */
export async function inventarioAtual(supabase: SupabaseClient, orgId: string): Promise<Inventario> {
  const [matriz, extras, { data }, { data: vinculos }, { data: cargos }, { data: acoes }] = await Promise.all([
    lerMatriz(supabase, orgId),
    extrasDosRiscos(supabase, orgId),
    supabase
      .from("risks")
      .select("id, risk_type, hazard, source, possible_harm, exposed_count, severity, probability, level, existing_controls, residual_severity, residual_probability, validated_at, activities(name, processes(name, sectors(name, units(name))))")
      .eq("organization_id", orgId)
      .order("level", { ascending: false }),
    supabase.from("risk_job_roles").select("risk_id, job_role_id").eq("organization_id", orgId),
    supabase.from("job_roles").select("id, name").eq("organization_id", orgId),
    supabase.from("actions").select("number, action, status, due_date, origin_ref").eq("organization_id", orgId).eq("origin", "pgr").order("number"),
  ]);
  const riscos = ((data ?? []) as unknown as RiscoBanco[]).map((r): LinhaInventario => {
    const p = r.activities.processes;
    const x = extras.get(r.id);
    return {
      id: r.id,
      unidade: p.sectors.units.name,
      setor: p.sectors.name,
      processo: p.name,
      atividade: r.activities.name,
      tipo: r.risk_type,
      perigo: r.hazard,
      fonte: r.source,
      dano: r.possible_harm,
      expostos: r.exposed_count,
      funcoes: (vinculos ?? [])
        .filter((v) => v.risk_id === r.id)
        .map((v) => cargos?.find((c) => c.id === v.job_role_id)?.name ?? "")
        .filter(Boolean)
        .sort(),
      severidade: r.severity,
      probabilidade: r.probability,
      nivel: r.level,
      matriz: x?.matrix_size ?? 5,
      controles_existentes: r.existing_controls,
      controles_adicionais: x?.additional_controls ?? null,
      severidade_residual: r.residual_severity,
      probabilidade_residual: r.residual_probability,
      situacao: x?.status ?? "ativo",
      validado_em: r.validated_at,
      acoes: (acoes ?? [])
        .filter((a) => a.origin_ref === r.id)
        .map((a) => ({ numero: a.number, acao: a.action, situacao: a.status, prazo: a.due_date })),
    };
  });
  riscos.sort((a, b) =>
    `${a.unidade}|${a.setor}|${a.processo}|${a.atividade}`.localeCompare(`${b.unidade}|${b.setor}|${b.processo}|${b.atividade}`, "pt-BR") ||
    b.nivel - a.nivel,
  );
  return { matriz, riscos };
}

const data = (s: string | null) =>
  s ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00` : s).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";

/** Abas do Excel: Inventário, Plano de ação e Matriz, com o aviso de revisão profissional. */
export function abasDoInventario(inv: Inventario, titulo: string): { nome: string; linhas: Celula[][] }[] {
  const m = inv.matriz;
  const residual = (r: LinhaInventario) =>
    r.severidade_residual && r.probabilidade_residual ? r.severidade_residual * r.probabilidade_residual : null;
  const inventario: Celula[][] = [
    ["Unidade", "Setor", "Processo", "Atividade", "Tipo", "Perigo", "Fonte ou circunstância", "Possíveis lesões", "Funções expostas",
      "Nº expostos", "Severidade", "Probabilidade", "Nível", "Classificação", "Controles existentes", "Controles adicionais",
      "Nível residual", "Classificação residual", "Situação", "Validado em", "Observação"],
    ...inv.riscos.map((r) => {
      const res = residual(r);
      return [
        r.unidade, r.setor, r.processo, r.atividade, TIPOS_RISCO[r.tipo] ?? r.tipo, r.perigo, r.fonte, r.dano, r.funcoes.join(", "),
        r.expostos, r.severidade, r.probabilidade, r.nivel, faixaDe(m, r.nivel).nome, r.controles_existentes, r.controles_adicionais,
        res, res ? faixaDe(m, res).nome : "", SITUACAO_RISCO[r.situacao] ?? r.situacao, data(r.validado_em),
        r.matriz !== m.size ? `Reavaliar: avaliado na matriz ${r.matriz}x${r.matriz}` : "",
      ];
    }),
    [],
    [titulo],
    [AVISO_PGR],
  ];
  const plano: Celula[][] = [
    ["Nº", "Ação", "Situação", "Prazo", "Perigo", "Atividade", "Setor", "Nível do risco"],
    ...inv.riscos.flatMap((r) =>
      r.acoes.map((a) => [
        `#${String(a.numero).padStart(4, "0")}`, a.acao, STATUS_ACAO[a.situacao] ?? a.situacao, data(a.prazo), r.perigo,
        r.atividade, `${r.unidade} › ${r.setor}`, `${faixaDe(m, r.nivel).nome} (${r.nivel})`,
      ]),
    ),
    [],
    [AVISO_PGR],
  ];
  const matriz: Celula[][] = [
    ["Matriz", `${m.size}x${m.size}`],
    ["Faixas", textoFaixas(m)],
    [],
    ["Nota", "Severidade", "Probabilidade"],
    ...m.severity_labels.map((s, i) => [i + 1, s, m.probability_labels[i]]),
  ];
  return [
    { nome: "Inventário", linhas: inventario },
    { nome: "Plano de ação", linhas: plano },
    { nome: "Matriz", linhas: matriz },
  ];
}
