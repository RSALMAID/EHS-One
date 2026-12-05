import { hoje } from "./datas";
import { createClient } from "./supabase/server";

export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export type Mes = {
  mes: number; // 0 a 11
  eventos: number; // todos os eventos (acidentes, incidentes, quase acidentes, ambientais)
  desvios: number;
  comLesao: number; // acidentes com e sem afastamento
  comAfastamento: number;
  dias: number; // perdidos + debitados
};

export type FiltroPainel = { unidade?: string | null; setor?: string | null };

type Rpc = {
  meses: { mes: number; eventos: number; desvios: number; comLesao: number; comAfastamento: number; dias: number }[];
  porTipo: Record<string, number> | null;
  acoes: { abertas: number; atrasadas: number; concluidasNoAno: number };
  /** Só vem com o módulo Checklists digitais ligado e a 0053 no banco. */
  inspecoes?: { concluidas: number; conformes: number; naoConformidades: number; porMes: [number, number][] } | null;
};

/** % de atendimento = Sim ÷ (Sim + Não); sem respostas aplicáveis, null. */
const atendimento = (sim: number, nao: number) => (sim + nao ? Math.round((sim / (sim + nao)) * 100) : null);

/**
 * Tudo o que o Painel mostra para um ano, com filtro opcional de unidade ou setor.
 * Usa a função do banco painel_indicadores (0021), que também atende o perfil Executivo.
 * Se o banco ainda não tem a 0021, cai nas consultas diretas (sem filtro).
 * Na V1 o painel não usa HHT nem DDS (módulos retirados). Checklists (0053) vêm de consulta direta,
 * só com o módulo ligado: o banco esconde os dados sem o módulo, e o perfil Executivo não os vê.
 */
export async function indicadores(orgId: string, ano: number, filtro: FiltroPainel = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_indicadores", {
    p_org: orgId,
    p_ano: ano,
    p_unidade: filtro.unidade || null,
    p_setor: filtro.setor || null,
  });
  if (!error && data) {
    const r = montar(data as Rpc);
    return { ...r, inspecoes: r.inspecoes ?? (await checklistsDireto(orgId, ano, filtro)) };
  }
  if (error && !["PGRST202", "42883"].includes(error.code ?? "")) {
    console.error("painel_indicadores falhou:", error);
  }
  return indicadoresDireto(orgId, ano);
}

function totais(meses: Mes[]) {
  const soma = (f: (m: Mes) => number) => meses.reduce((s, m) => s + f(m), 0);
  return {
    comLesao: soma((m) => m.comLesao),
    comAfastamento: soma((m) => m.comAfastamento),
    dias: soma((m) => m.dias),
  };
}

function montar(r: Rpc) {
  const meses: Mes[] = r.meses.map((m) => ({
    mes: m.mes,
    eventos: m.eventos,
    desvios: m.desvios,
    comLesao: m.comLesao,
    comAfastamento: m.comAfastamento,
    dias: m.dias,
  }));
  const i = r.inspecoes;
  const inspecoes = i
    ? {
        concluidas: i.concluidas,
        naoConformidades: i.naoConformidades,
        atendimento: atendimento(i.conformes, i.naoConformidades),
        atendimentoMes: i.porMes.map(([sim, nao]) => atendimento(sim, nao)),
      }
    : null;
  return { meses, total: totais(meses), porTipo: r.porTipo ?? {}, acoes: r.acoes, inspecoes };
}

export type Indicadores = Awaited<ReturnType<typeof indicadores>>;

/** Unidades e setores para os filtros do Painel. Lista vazia se o banco não tem a 0021. */
export async function filtrosPainel(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("painel_filtros", { p_org: orgId });
  const f = data as { unidades: { id: string; nome: string }[]; setores: { id: string; nome: string; unidade: string | null }[] } | null;
  return { unidades: f?.unidades ?? [], setores: f?.setores ?? [] };
}

/** Consultas diretas (antes da 0021). Cada consulta respeita a RLS (só a equipe vê). */
async function indicadoresDireto(orgId: string, ano: number) {
  const supabase = await createClient();
  const ini = `${ano}-01-01`;
  const fim = `${ano + 1}-01-01`;
  const [{ data: eventos }, { data: acoes }] = await Promise.all([
    supabase
      .from("events")
      .select("kind, occurred_at, lost_days, debited_days, status")
      .eq("organization_id", orgId)
      .neq("status", "cancelado")
      .gte("occurred_at", ini)
      .lt("occurred_at", fim),
    supabase.from("actions").select("status, due_date, closed_at").eq("organization_id", orgId),
  ]);

  const meses: Mes[] = MESES.map((_, mes) => ({ mes, eventos: 0, desvios: 0, comLesao: 0, comAfastamento: 0, dias: 0 }));
  const porTipo: Record<string, number> = {};
  for (const e of eventos ?? []) {
    porTipo[e.kind] = (porTipo[e.kind] ?? 0) + 1;
    // mês no fuso de Brasília
    const mes = Number(new Date(e.occurred_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(5, 7)) - 1;
    const m = meses[mes];
    if (e.kind.startsWith("desvio")) m.desvios++;
    else m.eventos++;
    if (e.kind === "acidente_com_afastamento" || e.kind === "acidente_sem_afastamento") m.comLesao++;
    if (e.kind === "acidente_com_afastamento") m.comAfastamento++;
    m.dias += (e.lost_days ?? 0) + (e.debited_days ?? 0);
  }

  const h = hoje();
  const lista = acoes ?? [];
  const aberta = (s: string) => s !== "concluida" && s !== "cancelada";
  const acoesResumo = {
    abertas: lista.filter((a) => aberta(a.status)).length,
    atrasadas: lista.filter((a) => aberta(a.status) && a.due_date && a.due_date < h).length,
    concluidasNoAno: lista.filter((a) => a.status === "concluida" && a.closed_at?.startsWith(String(ano))).length,
  };

  return { meses, total: totais(meses), porTipo, acoes: acoesResumo, inspecoes: null };
}

/**
 * Checklists do ano: concluídos e % de atendimento (Sim ÷ (Sim + Não)), total e por mês.
 * Consulta direta com a RLS: sem o módulo, sem a 0053 ou sem acesso, devolve null (o cartão some).
 */
async function checklistsDireto(orgId: string, ano: number, filtro: FiltroPainel) {
  const supabase = await createClient();
  let setores: string[] | null = null;
  if (filtro.setor) setores = [filtro.setor];
  else if (filtro.unidade) {
    const { data } = await supabase.from("sectors").select("id").eq("organization_id", orgId).eq("unit_id", filtro.unidade);
    setores = (data ?? []).map((x) => x.id);
  }
  let q = supabase
    .from("inspections")
    .select("status, inspected_on, inspection_answers(answer)")
    .eq("organization_id", orgId)
    .gte("inspected_on", `${ano}-01-01`)
    .lt("inspected_on", `${ano + 1}-01-01`);
  if (setores) q = q.in("sector_id", setores.length ? setores : ["00000000-0000-0000-0000-000000000000"]);
  const { data, error } = await q;
  if (error || !data?.length) return null;
  const porMes = MESES.map(() => [0, 0]);
  let sim = 0;
  let nao = 0;
  for (const i of data) {
    const m = Number(i.inspected_on.slice(5, 7)) - 1;
    for (const a of (i.inspection_answers as { answer: string | null }[]) ?? []) {
      if (a.answer === "conforme") {
        sim++;
        porMes[m][0]++;
      } else if (a.answer === "nao_conforme") {
        nao++;
        porMes[m][1]++;
      }
    }
  }
  return {
    concluidas: data.filter((i) => i.status === "concluida").length,
    naoConformidades: nao,
    atendimento: atendimento(sim, nao),
    atendimentoMes: porMes.map(([s, n]) => atendimento(s, n)),
  };
}
